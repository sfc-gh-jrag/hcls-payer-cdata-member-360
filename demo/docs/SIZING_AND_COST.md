# Sizing and cost

Measured on a fresh install into an empty AWS US West 2 account on 2026-12-11, using the credits in
`SNOWFLAKE.ACCOUNT_USAGE` (warehouse metering and service metering). Use these as order-of-magnitude
guidance; your account's rates and usage will differ.

## One install

| Item | Credits | Notes |
|---|---|---|
| `M360_INTERACTIVE_WH` | 0.63 | Interactive warehouses bill a 1-hour minimum each time they resume |
| `M360_ELT_WH` | 0.49 | Synthetic data, mastering, dynamic table refreshes |
| `M360_LIVE_WH` | 0.25 | Streaming domain refreshes |
| `M360_AI_WH` | 0.18 | Warehouse time around the AI functions |
| `M360_APP_WH` | 0.14 | App queries and procedures |
| AI functions (transcribe, parse, extract, complete, embed) | about 0.19 | 12 files plus role briefs |
| Cortex Agents | about 0.07 | A handful of test questions |
| Snowflake App Runtime | about 0.05 | Build and first hour of the app |
| **Total** | **about 2** | Install took 14 minutes |

AI and service lines are account-wide for the day of the test, in an account with little else running, so
they slightly overstate Member 360's share.

## Running it

| State | What costs credits | How to control it |
|---|---|---|
| Demo in progress | Interactive warehouse (1-hour minimum), app service, agent questions, AI on new files | Resume the interactive warehouse just before; suspend it after |
| Idle but installed | Dynamic tables with a 1-minute target lag keep refreshing on `M360_ELT_WH` and `M360_LIVE_WH`; the app service keeps running | `./install.sh pause` (storage only); resume within 1 day |
| Paused | Storage only | Check with `SELECT * FROM SNOWFLAKE.ACCOUNT_USAGE.DATABASE_STORAGE_USAGE_HISTORY WHERE DATABASE_NAME = 'MEMBER_360'` |

Guardrails created by the installer: resource monitor `M360_MONITOR` (100 credits a month; notify at 75% and 90%,
suspend at 100%) and budget `MEMBER_360.ADMIN.M360_BUDGET` (150 credits a month) covering the database and every
`M360_*` warehouse. Every warehouse is tagged with `WORKLOAD` and `COST_CENTER` for attribution; the app's
**Govern & Transform** tab reads the cost view.

## How it scales

The demo has 5,004 members. What changes as members grow:

| Driver | Grows with | Lever |
|---|---|---|
| Member mastering | Source records per blocking key, not all pairs | Keep blocks small (ZIP + name prefix); run mastering on a larger warehouse during backfill |
| Domain dynamic tables | Changed rows per refresh (incremental) | Raise `TARGET_LAG` for slow-moving domains (coverage, providers) to hours |
| Timeline and `APP.*` tables | All rows per refresh (`REFRESH_MODE = FULL`, because of row access policies with subqueries) | Fold policy checks into simpler expressions so these can refresh incrementally, or raise their lag |
| AI context | New files only; each file is processed once | Batch backfills on `M360_AI_WH` sized up for the run |
| Serving | Concurrent app users | Interactive warehouse size and `MAX_CONCURRENCY_LEVEL` (16 today) |
| Agents | Questions asked | Model choice (Sonnet 4.6 for team agents, Haiku 4.5 for record creation) and the agent budget in its spec |

For a production estimate, measure one month of real change volume per domain and the number of documents and
calls per month, then size from the per-file AI cost in `SNOWFLAKE.ACCOUNT_USAGE.CORTEX_FUNCTIONS_USAGE_HISTORY`.
