# Member 360 app (Snowflake App Runtime)

Next.js app deployed as `MEMBER_360.APP.MEMBER360_APP` (owner role `M360_ADMIN`). The installer deploys it last;
`../install.sh -c <conn> --only-app` redeploys only the app. Tabs:

- **Activate Data**: pick a member; golden record (demographics, coverage, PCP), one timeline in lanes (claims, pharmacy, labs, prior auth, care gaps, hospital, notes, calls, video, documents, coverage, PCP, address) with a time filter and drill-through to the source, including playing the call audio and video and opening PDFs.
- **Enable Insights & Actions**: the persona's role brief, next best actions already proposed (approve, refine by edit or by asking the agent, reject; Salesforce badge on connected types), and the persona's Cortex Agent with streamed reasoning, aware of the member on screen.
- **Govern & Transform**: policy bindings per table, persona lenses, lineage and dynamic table health, the data contract, quality scorecard and cost by workload.
- **Architecture**: an animated diagram of the data path; click a box for its Snowflake objects.

The header carries the persona switch, **Live** (one scripted event every 20 seconds), **Reset** (clears scenario and
live events and approvals), **Refresh** (moves every date so the history leads up to today, showing how many days
behind it is; clears nothing), and a jobs indicator: approvals, refinements and agent questions keep running while
you switch tabs.

## Access model

- **Persona role** (default): the server opens a session, runs `USE SECONDARY ROLES NONE` and `USE ROLE <persona role>`, then queries. Snowflake's masking and row access policies decide what each persona sees. Roles and warehouses come from fixed allowlists, and user input travels only as bind values (`lib/m360.ts`).
- **Signed-in user**: caller's rights as the viewer (`asCaller()`). Cortex Agents are called through the REST API (`agent:run`, streamed, with threads) with the viewer's token, so agents and Salesforce act as that person.
- Hot reads use `M360_INTERACTIVE_WH`, writes, procedures and agents use `M360_APP_WH`, and AI scenarios use `M360_AI_WH`. Every panel shows the role, warehouse and latency that served it. See `../docs/app_warehouse_routing.md`.
- Files are streamed through `/api/member/[id]/file` (`CORE.READ_STAGE_FILE`), because the app's content security policy blocks presigned stage URLs. The route checks member visibility and Part 2 before returning bytes.
- Per-deployment settings (for example the Salesforce org URL for record links) are read from `CORE.APP_SETTING`, not hard-coded.

## Design brief

- **Who and when:** payer leaders and team leads in a live show-and-tell; the presenter switches personas and fires events.
- **The one question:** what do we know about this member right now, from every source, and what changed?
- **Focal element:** the member's timeline lanes, with AI-signal marks and drill-through to the evidence.
- **Direction:** "clinical ledger": paper white, deep Snowflake navy ink, Snowflake blue accent, and modality hues from the Vision_Architecture layers. Source Serif display with Figtree text, light by default with a dark toggle. Deliberately not a dark sci-fi dashboard, and not a row of stat cards.
- **Signature detail:** ruled-ledger lanes where each modality is a line of evidence, plus a served-by tag on every panel naming the Snowflake role and warehouse.
- **Next step:** ask the team agent, approve a proposed action, link an identity, or fire the next live scenario.
- **Trust:** every event shows when it happened and when it became known. Signals carry model and as-of. Cost notes the ACCOUNT_USAGE lag. Data is synthetic.

## Run and deploy

```bash
npm ci
printf "SNOWFLAKE_CONNECTION_NAME=<conn>\nHOT_WAREHOUSE=M360_APP_WH\n" > .env.local
npm run dev
snow app deploy -c <conn> --role M360_ADMIN
```

Keep `app/status` and `health_check: /status`. Don't remove the workspace-root pin in `next.config.mjs`. Use only the
official Snowflake logo (`public/brand/snowflake.png`) and icons (`public/icons/`); never redraw them.
