# App warehouse routing

The app runs with caller's rights (`@snowflake/sar-sdk`). Every query is routed to a warehouse by its type:

| Path | Warehouse | Objects | Why |
| --- | --- | --- | --- |
| Hot reads: member card, timeline, signals, identity crosswalk, steward queue, cohort tiles, member search | `M360_INTERACTIVE_WH` (interactive, XS, concurrency 16, fallback `M360_APP_WH`) | `MEMBER_360.APP.*` clustered dynamic tables (1-minute lag) | Low, consistent latency under concurrency; 5 s cap with transparent fallback |
| Writes and actions: steward approve/reject, scenario triggers, reset, approvals and refinements, `ACTION_LOG` | `M360_APP_WH` (standard) | `ADMIN.*` and `CORE.*` procedures, `IDENTITY.STEWARD_DECISION` | Interactive warehouses reject DML and stored procedure calls |
| Cortex Agents, Cortex Analyst (semantic views), Cortex Search | `M360_APP_WH`, `M360_AI_WH` | Semantic views in `CORE` and `DERIVED_*`, agents, `CORE.CS_MEMBER_EVIDENCE`, `CORE.CS_POLICIES` | Agent orchestration and generated SQL are not point lookups |
| Live AI processing (S3, S7-S9) | `M360_AI_WH` | `ADMIN.PROCESS_MEMBER_FILE` | AI functions over files |

Rules for app code:

1. Use one connection pool per warehouse. Set `warehouse` on the connection rather than issuing `USE WAREHOUSE` per request.
2. Write hot reads as selective `WHERE MEMBER_ID = ?` or `GOLDEN_ID = ?` lookups with bind variables, and give them a `LIMIT`. Push no joins to the client; the serving tables are already shaped for each panel.
3. After a write, keep polling the interactive read for up to 70 s (1-minute dynamic table lag) and show "refreshing" in the UI. Do not read raw tables to fake freshness.
4. Show Part 2 rows only when the caller's role allows it. Governance policies also enforce this; the UI filter is not the control.
5. Run `USE SECONDARY ROLES NONE` and then `USE ROLE <persona>` on every app session. The policies use `IS_ROLE_IN_SESSION`, so default secondary roles (for example a user who also holds ACCOUNTADMIN) would unmask data.

Benchmark (XS, warm, result cache off, December 2026): hot-path lookups ran in 42-52 ms on `M360_INTERACTIVE_WH`, against 46-270 ms on standard `M360_APP_WH`, where compile time dominated. The first query after resume took about 1 s while compiling.

Cost: an interactive warehouse has a minimum `AUTO_SUSPEND` of 1 hour. Resume it about 10 minutes before the demo and suspend it afterwards. It is tagged `WORKLOAD=APP_INTERACTIVE` and attached to `M360_BUDGET` and `M360_MONITOR`.
