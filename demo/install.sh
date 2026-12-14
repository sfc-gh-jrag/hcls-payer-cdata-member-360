#!/usr/bin/env bash
# Member 360 on Snowflake: one-command install (data, AI, governance, agents, app) into any Snowflake account.
#
#   ./install.sh -c <connection>                 install everything; presenter = the connection's user
#   ./install.sh doctor -c <connection>          check prerequisites only, with a fix line for anything missing
#   ./install.sh status -c <connection>          app, warehouses and dynamic table state
#   ./install.sh pause | resume -c <connection>  suspend everything between demos (storage cost only) / bring it back
#   ./install.sh reset -c <connection>           clear scenario and live events and approvals (same as Reset in the app)
#   ./install.sh refresh -c <connection>         move every date so the history leads up to today (or --as-of DATE); clears nothing
#   ./install.sh uninstall -c <connection>       drop everything the installer created and nothing else
#
# Settings come from flags, then environment variables, then demo/config.env (copy config.env.template), then defaults:
# SNOW_CONNECTION, DEMO_USER, M360_DATABASE, M360_PREFIX, ADMIN_ROLE, M360_COST_CONTROLS, SF_MCP_SERVER, SF_INTEGRATION,
# SF_ORG_URL. Requires the Snowflake CLI (snow >= 3.14); see README for the privileges ADMIN_ROLE needs.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
LOG_DIR="$ROOT/.deploy-logs"
BUILD="$ROOT/.build"
# config.env only fills settings that are not already set in the environment
if [[ -f "$ROOT/config.env" ]]; then
  while IFS='=' read -r k v; do
    [[ "$k" =~ ^[A-Z_][A-Z0-9_]*$ ]] || continue
    [[ -z "${!k:-}" ]] && { v="${v%\"}"; v="${v#\"}"; export "$k=$v"; }
  done < <(grep -E '^[A-Z_][A-Z0-9_]*=' "$ROOT/config.env")
fi
CONN="${SNOW_CONNECTION:-}"
DB="${M360_DATABASE:-MEMBER_360}"
PREFIX="${M360_PREFIX:-M360}"
COST_CONTROLS="${M360_COST_CONTROLS:-1}"
USER_NAME="${DEMO_USER:-}"
SF_MCP_SERVER="${SF_MCP_SERVER:-}"
SF_INTEGRATION="${SF_INTEGRATION:-}"
SF_ORG_URL="${SF_ORG_URL:-}"
ADMIN_ROLE="${ADMIN_ROLE:-ACCOUNTADMIN}"
WITH_COWORK=0; SKIP_APP=0; ONLY_APP=0; REGEN=0; YES=0
AS_OF="${AS_OF:-}"
COMMAND=install

usage() { sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; cat <<'EOF'

Commands: install (default), doctor, status, pause, resume, reset, refresh, uninstall

Options:
  -c, --connection NAME     snow CLI connection (required)
  -u, --user NAME           Snowflake user who presents (default: the connection's user)
  -d, --database NAME       database to install into (default MEMBER_360); must be new or created by this installer
  -p, --prefix NAME         prefix for warehouses, roles and the resource monitor (default M360 -> M360_APP_WH, M360_ADMIN)
      --admin-role ROLE     role that runs the install (default ACCOUNTADMIN; see README for a least-privilege role)
      --no-cost-controls    skip the resource monitor and budget (needed when ADMIN_ROLE cannot create them)
      --sf-mcp-server FQN   external Salesforce MCP server in this account (enables Approve & send to Salesforce)
      --sf-integration NAME OAuth security integration behind that server
      --sf-org-url URL      Salesforce org base URL, for record links in the app
      --with-cowork         also add a "Member 360" profile to Snowflake CoWork (SNOWFLAKE_INTELLIGENCE_OBJECT_DEFAULT)
      --as-of YYYY-MM-DD    with install or refresh: make the history lead up to this day instead of today
      --skip-app            install data, AI and agents only
      --only-app            redeploy only the Snowflake App Runtime app
      --regen-assets        regenerate PDFs, call audio and video first (needs Python, reportlab, Pillow, ffmpeg, macOS say)
  -y, --yes                 do not ask for confirmation
  -h, --help
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    install|doctor|status|pause|resume|reset|refresh|uninstall) COMMAND="$1"; shift ;;
    -c|--connection) CONN="$2"; shift 2 ;;
    -u|--user) USER_NAME="$2"; shift 2 ;;
    -d|--database) DB="$2"; shift 2 ;;
    -p|--prefix) PREFIX="$2"; shift 2 ;;
    --admin-role) ADMIN_ROLE="$2"; shift 2 ;;
    --no-cost-controls) COST_CONTROLS=0; shift ;;
    --sf-mcp-server) SF_MCP_SERVER="$2"; shift 2 ;;
    --sf-integration) SF_INTEGRATION="$2"; shift 2 ;;
    --sf-org-url) SF_ORG_URL="$2"; shift 2 ;;
    --with-cowork) WITH_COWORK=1; shift ;;
    --as-of) AS_OF="$2"; shift 2 ;;
    --skip-app) SKIP_APP=1; shift ;;
    --only-app) ONLY_APP=1; shift ;;
    --regen-assets) REGEN=1; shift ;;
    --teardown) COMMAND=uninstall; shift ;;   # older flag, kept as an alias
    -y|--yes) YES=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1"; usage; exit 2 ;;
  esac
done

# ---------- helpers ----------
bold() { printf '\033[1m%s\033[0m\n' "$*"; }
step() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
ok()   { printf '    \033[32mok\033[0m  %s\n' "$*"; }
warn() { printf '    \033[33mwarn\033[0m %s\n' "$*"; }
die()  { printf '\n\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }
confirm() { [[ $YES == 1 ]] && return 0; read -r -p "$1 [y/N] " a; [[ "$a" =~ ^[Yy]$ ]]; }

mkdir -p "$LOG_DIR"
# Retry a command up to 3 times (network blips); output goes wherever the caller redirects it
retry() { local attempt; for attempt in 1 2 3; do "$@" && return 0; sleep $((attempt * 5)); done; return 1; }
# Run a statement as the admin role (retried on transient errors); prints nothing unless it fails
q() {
  local attempt
  for attempt in 1 2 3; do
    snow sql -c "$CONN" --role "$ADMIN_ROLE" --enable-templating NONE -q "$1" >"$LOG_DIR/last_query.log" 2>&1 && return 0
    sleep $((attempt * 5))
  done
  echo "    statement failed: $1" >&2; cat "$LOG_DIR/last_query.log" >&2; return 1
}
# Single scalar value from a query (retried: transient network errors should not fail a deploy)
scalar() {
  local out attempt
  for attempt in 1 2 3; do
    out="$(snow sql -c "$CONN" --role "$ADMIN_ROLE" --enable-templating NONE --format JSON -q "$1" 2>/dev/null | python3 -c 'import json,sys; r=json.load(sys.stdin); r=r[-1] if r and isinstance(r[0],list) else r; print(list(r[0].values())[0] if r else "")' 2>/dev/null)" && [[ -n "$out" ]] && { echo "$out"; return 0; }
    sleep $((attempt * 5))
  done
  echo ""
}

# Copy sql/, agents/ and app/ to .build/ with the configured database and prefix. Plain whole-word substitution
# (not snow templating), because many scripts contain literal & and <% text. Defaults leave the files unchanged.
render() {
  rm -rf "$BUILD"; mkdir -p "$BUILD"
  rsync -a --exclude node_modules --exclude .next --exclude 'tsconfig.tsbuildinfo' --exclude '.env*' \
    "$ROOT/sql" "$ROOT/agents" "$ROOT/app" "$BUILD/"
  find "$BUILD" -type f \( -name '*.sql' -o -name '*.md' -o -name '*.ts' -o -name '*.tsx' -o -name '*.yml' -o -name '*.yaml' -o -name '*.json' \) \
    ! -name 'package*.json' -print0 \
    | M360_DB="$DB" M360_PFX="$PREFIX" M360_CC="$COST_CONTROLS" xargs -0 perl -0pi -e '
        if (!$ENV{M360_CC}) {
          s/^CREATE RESOURCE MONITOR[^;]*;\n//mg;          # monitor and its TRIGGERS line
          s/^[^\n]*M360_BUDGET[^\n]*\n//mg;               # budget statements
          s/ RESOURCE_MONITOR\s*=\s*M360_MONITOR//g;      # inline on CREATE WAREHOUSE
          s/^\s*RESOURCE_MONITOR\s*=\s*M360_MONITOR\n//mg;
        }
        s/\bM360_(?=[A-Z])/$ENV{M360_PFX}_/g;
        s/\bM360(?=\\\\_%)/$ENV{M360_PFX}/g;           # LIKE '\''M360\\_%'\'' filters in cost views
        # database last, so a database name that starts with M360_ is not re-prefixed
        s/\bMEMBER_360\b/$ENV{M360_DB}/g;
      '
}

# Run one SQL file; only files that use <% var %> are templated (others contain literal & and <% text)
run_sql() {
  local file="$1"; shift
  local name; name="$(basename "$file")"
  local log="$LOG_DIR/${name%.sql}.log"
  local args=(--enable-templating NONE)
  grep -q '<%' "$file" && args=(--enable-templating STANDARD "$@")
  printf '    %-34s' "$name"
  local t0=$SECONDS
  if snow sql -c "$CONN" --role "$ADMIN_ROLE" -f "$file" "${args[@]}" >"$log" 2>&1; then
    printf '\033[32mok\033[0m  (%ss)\n' "$((SECONDS - t0))"
  else
    printf '\033[31mfailed\033[0m\n'; tail -n 25 "$log" >&2
    die "$name failed. Full log: $log. Fix the cause and re-run ./install.sh (every script is re-runnable)."
  fi
}

upload_assets() {
  local pair dir stage
  for pair in docs:DOCS_STAGE policies:POLICY_STAGE audio:AUDIO_STAGE video:VIDEO_STAGE; do
    dir="${pair%%:*}"; stage="${pair#*:}"
    retry snow stage copy "$ROOT/assets/$dir/" "@${DB}.CORE.$stage" -c "$CONN" --role "$ADMIN_ROLE" --overwrite >"$LOG_DIR/upload_$dir.log" 2>&1 || { tail "$LOG_DIR/upload_$dir.log"; die "upload of assets/$dir failed"; }
    q "ALTER STAGE ${DB}.CORE.$stage REFRESH" || die "refresh of stage $stage failed"
    ok "assets/$dir -> @${DB}.CORE.$stage"
  done
}

upload_skills() {
  local skill name schema
  for skill in "$BUILD"/agents/skills/*/; do
    name="$(basename "$skill")"
    case "$name" in
      prepare_outreach_call) schema=DERIVED_CARE_MGMT ;; summarize_for_rereview) schema=DERIVED_UM ;;
      close_gap_playbook) schema=DERIVED_QUALITY ;; *) schema=CORE ;;
    esac
    retry snow stage copy "${skill}SKILL.md" "@${DB}.$schema.SKILL_STAGE/skills/$name/" -c "$CONN" --role "$ADMIN_ROLE" --overwrite >"$LOG_DIR/skill_$name.log" 2>&1 || die "upload of skill $name failed"
    ok "skill $name -> @${DB}.$schema.SKILL_STAGE"
  done
}

# ---------- preflight ----------
[[ -n "$CONN" ]] || { usage; die "set a connection with -c <name> (see: snow connection list; add one with: snow connection add)"; }
if [[ -n "$SF_MCP_SERVER" ]]; then
  [[ "$SF_MCP_SERVER" =~ ^[A-Za-z0-9_\$]+\.[A-Za-z0-9_\$]+\.[A-Za-z0-9_\$]+$ ]] || die "--sf-mcp-server must be DATABASE.SCHEMA.NAME (got '$SF_MCP_SERVER')"
  [[ -n "$SF_INTEGRATION" && "$SF_INTEGRATION" =~ ^[A-Za-z0-9_\$]+$ ]] || die "--sf-integration is required with --sf-mcp-server (the OAuth security integration name)"
  [[ -z "$SF_ORG_URL" || "$SF_ORG_URL" =~ ^https://[A-Za-z0-9.-]+/?$ ]] || die "--sf-org-url must look like https://<org>.my.salesforce.com"
fi
[[ "$USER_NAME" =~ ^[A-Za-z0-9_.@$-]*$ ]] || die "--user '$USER_NAME' has unsupported characters"
[[ "$DB" =~ ^[A-Za-z][A-Za-z0-9_]*$ ]] || die "--database must be a plain identifier (letters, digits, _), got '$DB'"
[[ "$PREFIX" =~ ^[A-Za-z][A-Za-z0-9]*$ ]] || die "--prefix must be letters and digits only, got '$PREFIX'"
[[ "$ADMIN_ROLE" =~ ^[A-Za-z0-9_]+$ ]] || die "--admin-role must be a plain identifier, got '$ADMIN_ROLE'"
DB="$(tr '[:lower:]' '[:upper:]' <<<"$DB")"; PREFIX="$(tr '[:lower:]' '[:upper:]' <<<"$PREFIX")"
command -v rsync >/dev/null && command -v perl >/dev/null || die "rsync and perl are required (preinstalled on macOS and most Linux)"
[[ -z "$AS_OF" || "$AS_OF" =~ ^20[0-9]{2}-[01][0-9]-[0-3][0-9]$ ]] || die "--as-of must be YYYY-MM-DD (got '$AS_OF')"
command -v snow >/dev/null || die "Snowflake CLI not found. Fix: pip install snowflake-cli  (https://docs.snowflake.com/en/developer-guide/snowflake-cli/installation/installation)"
command -v python3 >/dev/null || die "python3 is required (used to read query results). Fix: install Python 3.9+"

step "Preflight"
SNOW_VER="$(snow --version 2>/dev/null | grep -Eo '[0-9]+\.[0-9]+(\.[0-9]+)?' | head -1)"
python3 -c "import sys; v=tuple(map(int,'$SNOW_VER'.split('.')[:2])); sys.exit(0 if v>=(3,14) else 1)" || die "snow $SNOW_VER is too old; 3.14+ is needed for 'snow app deploy' (pip install -U snowflake-cli)"
ok "Snowflake CLI $SNOW_VER"
snow_ok=0
for attempt in 1 2 3; do
  snow connection test -c "$CONN" >"$LOG_DIR/connection.log" 2>&1 && { snow_ok=1; break; }
  sleep $((attempt * 3))
done
[[ $snow_ok == 1 ]] || { cat "$LOG_DIR/connection.log"; die "connection '$CONN' failed. Fix: snow connection test -c $CONN, or snow connection add"; }
ACCOUNT="$(scalar "SELECT CURRENT_ORGANIZATION_NAME() || '-' || CURRENT_ACCOUNT_NAME()")"
REGION="$(scalar "SELECT CURRENT_REGION()")"; REGION="${REGION##*.}"
[[ -n "$ACCOUNT" ]] || die "could not query as role $ADMIN_ROLE on '$CONN'. Fix: GRANT ROLE $ADMIN_ROLE TO USER <you>, or set ADMIN_ROLE"
ok "connection $CONN -> $ACCOUNT ($REGION) as $ADMIN_ROLE"
DEPLOY_USER="$(scalar "SELECT CURRENT_USER()")"
[[ -n "$DEPLOY_USER" ]] || die "could not read the connection's user (network?). Re-run ./install.sh"
[[ -n "$USER_NAME" ]] || USER_NAME="$DEPLOY_USER"
ok "presenter user: $USER_NAME"
ok "database $DB, prefix ${PREFIX}_ (warehouses, roles), cost controls $([[ $COST_CONTROLS == 1 ]] && echo on || echo off)"
# Repeat non-default names in the commands printed for later, so they act on this copy
NAMES=""; [[ $DB != MEMBER_360 ]] && NAMES+=" -d $DB"; [[ $PREFIX != M360 ]] && NAMES+=" -p $PREFIX"

# ---------- day-2 commands ----------
case "$COMMAND" in
  status)
    step "Status"
    snow sql -c "$CONN" --role "$ADMIN_ROLE" --enable-templating NONE -q "SHOW APPLICATION SERVICES IN SCHEMA ${DB}.APP" 2>&1 | tail -n +1
    snow sql -c "$CONN" --role "$ADMIN_ROLE" --enable-templating NONE -q "SHOW WAREHOUSES LIKE '${PREFIX}%'" 2>&1
    snow sql -c "$CONN" --role "$ADMIN_ROLE" --enable-templating NONE -q "SHOW DYNAMIC TABLES IN DATABASE ${DB}" --format JSON 2>/dev/null \
      | python3 -c 'import json,sys,collections; r=json.load(sys.stdin); c=collections.Counter(x["scheduling_state"] for x in r); print("    dynamic tables:", dict(c))' || true
    exit 0 ;;
  pause)
    step "Pause"; scalar "CALL ${DB}.ADMIN.PAUSE()"; exit 0 ;;
  resume)
    step "Resume"; scalar "CALL ${DB}.ADMIN.RESUME()"; exit 0 ;;
  reset)
    step "Reset"; scalar "CALL ${DB}.ADMIN.RESET_DEMO()"; exit 0 ;;
  refresh)
    step "Refresh the history to ${AS_OF:-today}"
    echo "    Moves every date forward so the latest day is ${AS_OF:-today}. Nothing is cleared (that is ./install.sh reset)."
    confirm "Continue?" || exit 1
    scalar "CALL ${DB}.ADMIN.REFRESH_DEMO_DATA('$AS_OF')"
    echo "    The app shows the new dates within about a minute."; exit 0 ;;
esac

if [[ $COMMAND == uninstall ]]; then
  # Drop only objects this installer created: each carries a 'Member360' comment marker
  DB_COMMENT="$(scalar "SELECT COALESCE(COMMENT, '<none>') FROM SNOWFLAKE.INFORMATION_SCHEMA.DATABASES WHERE DATABASE_NAME = '$DB'")"
  if [[ -n "$DB_COMMENT" && "$DB_COMMENT" != "Member 360 AI-ready"* ]]; then
    die "database $DB exists but was not created by this installer (comment: '$DB_COMMENT'); not dropping it"
  fi
  bold "This drops $DB (all data, agents, the app), the ${PREFIX}_* warehouses and roles, and ${PREFIX}_MONITOR in $ACCOUNT."
  confirm "Continue?" || exit 1
  step "Uninstall"
  q "ALTER SNOWFLAKE INTELLIGENCE SNOWFLAKE_INTELLIGENCE_OBJECT_DEFAULT DROP AGENT ${DB}.CORE.MEMBER_360_PROFILE" 2>/dev/null || true
  [[ -n "$DB_COMMENT" ]] && q "DROP DATABASE IF EXISTS ${DB}" && ok "database ${DB}"
  for wh in INTERACTIVE_WH ELT_WH APP_WH AI_WH LIVE_WH; do
    c="$(snow sql -c "$CONN" --role "$ADMIN_ROLE" --enable-templating NONE --format JSON -q "SHOW WAREHOUSES LIKE '${PREFIX}_$wh'" 2>/dev/null | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r[0]["comment"] if r else "")' 2>/dev/null || true)"
    if [[ -z "$c" ]]; then continue
    elif [[ "$c" == Member360:* ]]; then q "DROP WAREHOUSE IF EXISTS ${PREFIX}_$wh" && ok "warehouse ${PREFIX}_$wh"
    else warn "kept warehouse ${PREFIX}_$wh (not created by this installer)"; fi
  done
  for r in CARE_MANAGER UM_CLINICIAN QUALITY_ANALYST MEMBER_SERVICES ACTUARY DATA_STEWARD ADMIN; do
    c="$(snow sql -c "$CONN" --role "$ADMIN_ROLE" --enable-templating NONE --format JSON -q "SHOW ROLES LIKE '${PREFIX}_$r'" 2>/dev/null | python3 -c 'import json,sys; r=json.load(sys.stdin); print((r[0]["comment"] or "-") if r else "")' 2>/dev/null || true)"
    if [[ -z "$c" ]]; then continue
    elif [[ "$c" == Member360:* ]]; then q "DROP ROLE IF EXISTS ${PREFIX}_$r" && ok "role ${PREFIX}_$r"
    else warn "kept role ${PREFIX}_$r (not created by this installer)"; fi
  done
  q "DROP RESOURCE MONITOR IF EXISTS ${PREFIX}_MONITOR" 2>/dev/null && ok "resource monitor ${PREFIX}_MONITOR" || true
  # The budget lives in ${DB}.ADMIN and goes with the database; Salesforce MCP grants were on objects in ${DB} too
  bold "Uninstall complete."; exit 0
fi

# Cortex models used: claude-sonnet-4-6 / claude-haiku-4-5 (agents), claude-sonnet-4-5 (AI_COMPLETE), AI_TRANSCRIBE,
# AI_PARSE_DOCUMENT, AI_EXTRACT, twelvelabs-marengo-embed-3-0 (video embeddings). Outside AWS US regions most need
# cross-region inference.
CR="$(snow sql -c "$CONN" --role "$ADMIN_ROLE" --enable-templating NONE --format JSON -q "SHOW PARAMETERS LIKE 'CORTEX_ENABLED_CROSS_REGION' IN ACCOUNT" 2>/dev/null | python3 -c 'import json,sys; r=json.load(sys.stdin); print(r[0]["value"] if r else "")' 2>/dev/null || true)"
if [[ "$REGION" != AWS_US_WEST_2 && "$REGION" != AWS_US_EAST_1 && ( -z "$CR" || "$CR" == DISABLED ) ]]; then
  warn "region $REGION with cross-region inference ${CR:-DISABLED}: some models may be unavailable."
  if confirm "    Enable cross-region inference (ALTER ACCOUNT SET CORTEX_ENABLED_CROSS_REGION = 'ANY_REGION')?"; then
    q "ALTER ACCOUNT SET CORTEX_ENABLED_CROSS_REGION = 'ANY_REGION'" && ok "cross-region inference enabled"
  fi
else
  ok "Cortex region $REGION, cross-region inference ${CR:-DISABLED}"
fi

if [[ -n "$SF_MCP_SERVER" ]]; then
  IFS=. read -r SF_DB SF_SCHEMA _ <<<"$SF_MCP_SERVER"
  q "DESCRIBE EXTERNAL MCP SERVER $SF_MCP_SERVER" || die "external MCP server $SF_MCP_SERVER not found or not visible to $ADMIN_ROLE. Fix: SHOW EXTERNAL MCP SERVERS IN ACCOUNT"
  ok "Salesforce MCP server $SF_MCP_SERVER (integration $SF_INTEGRATION)"
else
  ok "Salesforce: not configured (approvals are recorded in Snowflake only; see README to add it later)"
fi

if [[ $COMMAND == doctor ]]; then
  q "SELECT 1 FROM ${DB}.INFORMATION_SCHEMA.SCHEMATA LIMIT 1" 2>/dev/null && ok "Member 360 is installed in this account" || ok "Member 360 is not installed yet"
  bold "Prerequisites look good."; exit 0
fi

echo
bold "Installing Member 360 into $ACCOUNT with connection '$CONN'."
echo "    Creates database ${DB}, warehouses ${PREFIX}_*, roles ${PREFIX}_*$([[ $COST_CONTROLS == 1 ]] && echo ', a resource monitor (100 credits/month) and a budget')."
echo "    About 15 minutes; a full install uses about 2 credits."
[[ $ONLY_APP == 1 ]] && echo "    Only the app will be deployed."
confirm "Continue?" || exit 1
START=$SECONDS
render
ok "rendered sql/, agents/ and app/ into .build/ for $DB / ${PREFIX}_"

# ---------- data, AI, governance, agents ----------
if [[ $ONLY_APP == 0 ]]; then
  if [[ $REGEN == 1 ]]; then
    step "Regenerating assets"
    python3 "$ROOT/scripts/gen_assets.py" && python3 "$ROOT/scripts/gen_assets_rich.py"
  fi

  step "Foundation, synthetic data, stages"
  run_sql "$BUILD/sql/00_foundation.sql" -D "demo_user=$USER_NAME"
  # The connection's own user deploys the app as ${PREFIX}_ADMIN, even when the presenter is someone else
  q "GRANT ROLE ${PREFIX}_ADMIN TO USER IDENTIFIER('\"$DEPLOY_USER\"')" || die "could not grant ${PREFIX}_ADMIN to $DEPLOY_USER"
  run_sql "$BUILD/sql/01_raw_synthetic.sql"
  run_sql "$BUILD/sql/01b_storylines.sql"
  run_sql "$BUILD/sql/02_stages.sql"
  upload_assets

  step "Identity, Iceberg domains, AI context (AI steps take a few minutes)"
  run_sql "$BUILD/sql/03_spine.sql"
  run_sql "$BUILD/sql/04_domains.sql"
  # Dynamic tables refresh on their own lag; force one pass so the AI context builds on populated domains
  q "ALTER DYNAMIC TABLE ${DB}.CORE.CARE_NOTE REFRESH" || true
  run_sql "$BUILD/sql/05_context.sql"

  step "Live scenarios, serving, governance, semantic views, agents, product, app grants"
  for f in "$BUILD"/sql/0[6-9]_*.sql "$BUILD"/sql/[1-9][0-9]_*.sql; do
    [[ -e "$f" ]] || continue
    run_sql "$f"
    [[ "$(basename "$f")" == 10_agent_tools.sql ]] && upload_skills
  done

  if [[ -n "$SF_MCP_SERVER" ]]; then
    step "Salesforce via MCP"
    run_sql "$BUILD/sql/optional/17_salesforce_mcp.sql" -D "sf_mcp_server=$SF_MCP_SERVER" -D "sf_mcp_db=$SF_DB" -D "sf_mcp_schema=$SF_SCHEMA" -D "sf_integration=$SF_INTEGRATION" -D "sf_org_url=${SF_ORG_URL%/}"
  fi
  if [[ $WITH_COWORK == 1 ]]; then
    step "Snowflake CoWork profile"
    run_sql "$BUILD/sql/optional/18_cowork_profile.sql"
  fi
  # Snapshot policy bindings again now that every policy is attached (the app's Govern view reads it)
  run_sql "$BUILD/sql/14_app_grants.sql"

  step "Demo clock: move the synthetic history to ${AS_OF:-today}"
  # A re-install rewinds the clock to the base date; clear scenario and live rows left by an earlier run first
  # (they already carry current dates and would otherwise be pushed into the future by the shift)
  scalar "CALL ${DB}.ADMIN.RESET_DEMO()" >/dev/null
  CLOCK="$(scalar "CALL ${DB}.ADMIN.REFRESH_DEMO_DATA('$AS_OF')")"
  [[ "$CLOCK" == *'"status":"error"'* || -z "$CLOCK" ]] && die "demo clock refresh failed: ${CLOCK:-no response}. Re-run: ./install.sh refresh -c $CONN"
  ok "$(python3 -c 'import json,sys; r=json.loads(sys.argv[1]); print("history now runs through " + r.get("to", r.get("dataThrough", "?")) + (" (moved %s days)" % r["shiftedDays"] if r.get("shiftedDays") else ""))' "$CLOCK" 2>/dev/null || echo "$CLOCK")"
fi

# ---------- app ----------
APP_URL=""
if [[ $SKIP_APP == 0 ]]; then
  step "Snowflake App Runtime app (builds on Snowflake, ~3 minutes)"
  ( cd "$BUILD/app" && snow app deploy -c "$CONN" --role ${PREFIX}_ADMIN ) >"$LOG_DIR/app_deploy.log" 2>&1 || { tail -n 30 "$LOG_DIR/app_deploy.log"; die "app deploy failed. Full log: $LOG_DIR/app_deploy.log"; }
  APP_URL="$(grep -Eo 'https://[A-Za-z0-9.-]+\.snowflakecomputing\.app' "$LOG_DIR/app_deploy.log" | tail -1)"
  ok "app ${APP_URL:-deployed}"
fi

# ---------- summary ----------
echo
bold "Member 360 is installed ($(( (SECONDS - START) / 60 )) min $(( (SECONDS - START) % 60 )) s)."
[[ -n "$APP_URL" ]] && echo "    App:        $APP_URL   (sign in as $USER_NAME)"
echo "    Database:   ${DB}      Logs: $LOG_DIR"
echo "    Demo day:   ALTER WAREHOUSE ${PREFIX}_INTERACTIVE_WH RESUME;   (~10 min before), see docs/DEMO_GUIDE.md"
echo "    Reset:      ./install.sh reset -c $CONN$NAMES   or the Reset button in the app"
echo "    Idle:       ./install.sh pause -c $CONN$NAMES   (storage cost only; resume within 1 day)"
echo "    Current:    ./install.sh refresh -c $CONN$NAMES  (moves the history up to today before a later demo)"
echo "    Remove:     ./install.sh uninstall -c $CONN$NAMES"
if [[ -n "$SF_MCP_SERVER" ]]; then
  echo "    Salesforce: each presenter connects once: CoWork > Connectors, or CALL SYSTEM\$START_USER_OAUTH_FLOW('$SF_INTEGRATION');"
fi
