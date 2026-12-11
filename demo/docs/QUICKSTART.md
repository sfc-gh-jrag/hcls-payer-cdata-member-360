# Quickstart

A walk through `./install.sh`, step by step, with what each step creates. The whole install takes about 15
minutes; most of it is the AI steps and the app build.

## 0. Before you start

```bash
pip install snowflake-cli          # 3.14 or later
snow connection add                # once per account; any authenticator works
./install.sh doctor -c <connection>
```

`doctor` checks the CLI version, the connection, that the user can use `ACCOUNTADMIN`, the Cortex region and
cross-region inference, and (if you pass `--sf-mcp-server`) that the Salesforce MCP server exists. It changes
nothing.

## 1. Install

```bash
./install.sh -c <connection>                    # presenter = the connection's user
./install.sh -c <connection> --user JDOE        # grant the demo roles to someone else as well
```

| Phase | Scripts | Creates | Typical time |
|---|---|---|---|
| Preflight | | Checks only; offers to enable cross-region inference outside AWS US regions | 1 min |
| Foundation, data, stages | `00`, `01`, `01b`, `02` + file upload | `MEMBER_360` and its 10 schemas, `M360_*` warehouses and roles, resource monitor and budget, 5,004 synthetic members with 24 months of storyline history, 12 files on stages | 2-3 min |
| Identity, domains, AI context | `03`, `04`, `05` | Member mastering, 13 Iceberg dynamic tables, transcripts, parsed documents, extracted fields, member signals, Cortex Search, the timeline | 4 min |
| Live, serving, governance, agents, product | `06`-`21` + skill upload | Scenarios and live feed, `APP.*` serving tables and the interactive warehouse, masking and row access, semantic views, 5 agents, data contract and quality checks, app grants, pause/resume, demo clock | 5 min |
| Demo clock | `ADMIN.REFRESH_DEMO_DATA` | Moves the history (written as of 1 December 2026) so it leads up to today, or `--as-of YYYY-MM-DD` | 1-2 min |
| App | `snow app deploy` in `app/` | `MEMBER_360.APP.MEMBER360_APP`, built on Snowflake | 3 min |

At the end it prints the app URL. Sign in as the presenter user.

## 2. Optional add-ons

Re-running with more options only adds what is new:

```bash
# Approve & send to Salesforce through an existing external MCP server
./install.sh -c <connection> --sf-mcp-server <DB>.<SCHEMA>.<SERVER> --sf-integration <OAUTH_INTEGRATION> \
  --sf-org-url https://<org>.my.salesforce.com

# A "Member 360" profile in Snowflake CoWork that routes to the five agents
./install.sh -c <connection> --with-cowork
```

Find the MCP server and its integration with `SHOW EXTERNAL MCP SERVERS IN ACCOUNT;` (the `api_integration`
column). Each presenter then connects Salesforce once: Snowflake CoWork > Connectors, or
`CALL SYSTEM$START_USER_OAUTH_FLOW('<OAUTH_INTEGRATION>');`.

## 3. Check it worked

```sql
SELECT COUNT(*) FROM MEMBER_360.CORE.MEMBER;                 -- 5004
SELECT COUNT(*) FROM MEMBER_360.CORE.MEMBER_FILE;            -- 9 member files (plus 3 policies on POLICY_STAGE)
SHOW AGENTS IN DATABASE MEMBER_360;                          -- 5 (6 with Salesforce)
SELECT * FROM MEMBER_360.PRODUCT.QUALITY_SCORECARD;          -- all checks passing
```

Or `./install.sh status -c <connection>`.

## 4. Between demos and when you are done

```bash
./install.sh refresh -c <connection>     # before a demo on a later day: history leads up to today
./install.sh pause -c <connection>       # storage cost only; resume within 1 day
./install.sh resume -c <connection>
./install.sh uninstall -c <connection>   # drops MEMBER_360, the M360_* warehouses and roles, and M360_MONITOR
```

Uninstall removes only what the installer created. It does not touch the Salesforce MCP server or its
integration, which belong to the account.
