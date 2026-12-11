# Installing Member 360 (instructions for coding agents)

If a user asks you to install, deploy or set up this solution, use `install.sh` in this folder. Do not run the SQL
files by hand, and do not deploy `app/` on its own on a fresh account: `install.sh` runs everything in order,
uploads the files and skills, and deploys the app last.

## Before you run anything, ask the user

Run `bash install.sh doctor -c <connection>` once the connection is known; it checks prerequisites and changes
nothing. Then use your question tool and ask all of these in one go, with the defaults shown:

1. **Target connection.** Which Snowflake CLI connection to install with (`snow connection list`). The connection's user needs `ACCOUNTADMIN`, or set `ADMIN_ROLE`.
2. **Presenter.** Which Snowflake user presents the demo and gets the `M360_*` roles. Default: the connection's user (`--user`).
3. **Salesforce via MCP (optional).** Approving a care or UM action can create a Salesforce Task or Case through an external MCP server that already exists in the target account. First list what exists:
   ```sql
   SHOW EXTERNAL MCP SERVERS IN ACCOUNT;   -- the api_integration column is the OAuth integration to pass
   ```
   Show the user any Salesforce MCP servers found and ask whether to connect one. If yes, use its `database_name.schema_name.name` and `api_integration`, and ask for the Salesforce org URL (`https://<org>.my.salesforce.com`, used for record links). If none exist or the user says no, install without Salesforce: approvals are then recorded in Snowflake only, and it can be added later by re-running with the flags.
4. **CoWork profile (optional).** Whether to add a "Member 360" profile to Snowflake CoWork (`--with-cowork`). Default: no.
5. **Demo date (optional).** The history is moved so it leads up to today. Ask whether the demo is on a later day; if so pass `--as-of YYYY-MM-DD`, or tell the user to run `bash install.sh refresh -c <connection>` on the day.

Also tell the user what the install creates: database `MEMBER_360`, warehouses `M360_*` (including an interactive
warehouse), roles `M360_*`, resource monitor `M360_MONITOR` (100 credits/month) and a budget. It takes about 15
minutes and about 2 credits, and uses Cortex AI functions on the bundled synthetic files.

## Run

```bash
bash install.sh -c <connection> [--user <USER>] [--with-cowork] \
  [--sf-mcp-server <DB.SCHEMA.SERVER> --sf-integration <INTEGRATION> --sf-org-url <https://org.my.salesforce.com>] -y
```

- Pass `-y` only after the user has confirmed the questions above; it skips the script's own confirmation.
- The run takes about 15 minutes. Run it detached (for example `nohup ... &` with output to a log file) and poll the log; do not interrupt it. Each step is logged in `.deploy-logs/`.
- Every step can be re-run. If a step fails, read its log, check [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md), fix the cause, and run the same command again.
- `bash install.sh --help` lists every command and option. Day-2 commands: `status`, `reset`, `refresh [--as-of DATE]`, `pause`, `resume`, `--only-app`; `uninstall` removes everything (ask the user first).

## After the install

Report back to the user:
- the app URL from the last lines of the output (they sign in as the presenter user),
- `ALTER WAREHOUSE M360_INTERACTIVE_WH RESUME;` about 10 minutes before a demo, and `bash install.sh pause -c <connection>` after (resume within 1 day),
- if Salesforce was connected: each presenter connects Salesforce once (Snowflake CoWork > Connectors, or `CALL SYSTEM$START_USER_OAUTH_FLOW('<integration>');`) before approving actions,
- that the Business Ontology (Cortex Sense) is not created by the script; `ontology/scope.member_360.yaml` is the scope to rebuild it with the context-builder skill, after updating `managing_domain_id` for the new account,
- [docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md) for how to run the demo.

## Rules

- Never commit or push without the user explicitly asking.
- All data in this solution is synthetic. Do not load real member data into it unless the user confirms the account is approved for PHI.

See [README.md](README.md) for the full picture and [app/AGENTS.md](app/AGENTS.md) for working on the app.
