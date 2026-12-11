# Troubleshooting

Fixes for the errors seen while building and installing Member 360. Each step logs to `.deploy-logs/<step>.log`;
start there. Every step is re-runnable, so after a fix run the same `./install.sh` command again.

## Install

| Symptom | Cause | Fix |
|---|---|---|
| `could not query as role ACCOUNTADMIN` right after `connection ... ok` | A network blip on the first query, or the user lacks the role | The installer retries 3 times. If it persists: `snow sql -c <conn> --role ACCOUNTADMIN -q "SELECT 1"`, and grant the role or set `ADMIN_ROLE` |
| `snow ... is too old` | `snow app deploy` needs Snowflake CLI 3.14+ | `pip install -U snowflake-cli` |
| Each step takes 20-30 s even when trivial | The CLI is slow to start from a synced folder (Google Drive, OneDrive) | Clone to a local folder; the install is the same |
| A step fails with a templating error on `&` or `<%` | SQL text was templated | Only files that use `<% var %>` are templated; keep literal `&` out of templated files |
| `not incrementalizable ... policies with subqueries` | A dynamic table reads a table with a row access policy that uses a subquery | Set `REFRESH_MODE = FULL` on that dynamic table (already done for the timeline and `APP.*` tables) |
| `... already has a row access policy` or `cannot replace a policy that is attached` on re-run | Re-running governance | The governance scripts detach and re-attach inside `EXECUTE IMMEDIATE`; pull the latest scripts |
| `external MCP server ... not found` | Wrong name, or not visible to the admin role | `SHOW EXTERNAL MCP SERVERS IN ACCOUNT;` and pass `database_name.schema_name.name` |
| App deploy fails | See `.deploy-logs/app_deploy.log` | `./install.sh -c <conn> --only-app` after fixing; for build logs use the `SELECT * FROM TABLE(...!SPCS_GET_LOGS())` line in that log |

## App

| Symptom | Cause | Fix |
|---|---|---|
| `upstream connect error ... remote connection failure` right after a deploy | The new version is still starting | Wait a minute and reload |
| Panels slow on the first click | Interactive warehouse is suspended | `ALTER WAREHOUSE M360_INTERACTIVE_WH RESUME;` (it falls back to `M360_APP_WH` meanwhile) |
| PDF, audio or video doesn't open | Files are streamed through the app's file route; presigned URLs are blocked by the app's content security policy | Check `CORE.READ_STAGE_FILE` exists (`19_file_serving.sql`) and the persona can see the member; Part 2 files open only for UM |
| A persona sees data it shouldn't | The session kept secondary roles | Sessions must run `USE SECONDARY ROLES NONE`; the app does this per persona. When testing in a worksheet, run it too |
| New events don't appear | Dynamic table lag is 1 minute; the app polls | Wait about a minute. If still missing: `SELECT * FROM TABLE(MEMBER_360.INFORMATION_SCHEMA.DYNAMIC_TABLE_REFRESH_HISTORY()) WHERE STATE <> 'SUCCEEDED';` |
| Files missing after Reset | Older versions of Reset removed baseline files | Current `RESET_DEMO` keeps baseline member files; re-run install to update |

## Agents and Salesforce

| Symptom | Cause | Fix |
|---|---|---|
| Agent call fails with a permission error | The app owner lacks a `CALLER` grant on an agent or tool | Re-run `17_actions_rest.sql` and `14_app_grants.sql` (re-run install) |
| "Salesforce not connected for your user" | OAuth is per Snowflake user | Connect in Snowflake CoWork > Connectors, or `CALL SYSTEM$START_USER_OAUTH_FLOW('<integration>');`, then **Retry** |
| Agents don't show in Snowflake CoWork | The account uses CoWork profiles, which only show agents attached to a profile | `./install.sh -c <conn> --with-cowork` adds a Member 360 profile; `GRANT USAGE ON AGENT ...` to the roles that should see it |
| Agent answers are slow | Model and tool calls | Team agents use Sonnet 4.6; first answers typically take 5-10 s and stream progress |

## Demo clock

| Symptom | Cause | Fix |
|---|---|---|
| Dates look a year old | The history was last moved on an earlier day | **Refresh** in the app header, or `./install.sh refresh -c <conn>` |
| Scenario events and approvals are still there after a refresh | Refresh never clears anything; it only moves dates | Run **Reset** too if you want a clean start |
| `refresh` says "already runs through" | The clock is already at or past the target; refresh only moves forward | Pick a later `--as-of`, or re-install to start again from 1 December 2026 |
| `refresh` returns `"status":"error"` | The shift runs in one transaction and rolled back | Nothing changed; fix the reported error and run it again |
| A PDF or recording mentions an older date than the app | The files themselves keep their original dates; the app shows the shifted dates from the extracted text | Expected; say so if asked |

## Pause and resume

| Symptom | Cause | Fix |
|---|---|---|
| A dynamic table fails after a long pause | Incremental dynamic tables can't resume after their base tables' Time Travel retention (default 1 day) | Re-run `./install.sh -c <conn>`; keep pauses under a day |
| App shows errors after resume | The app service takes a minute to start | Wait for `./install.sh status` to show it running |
