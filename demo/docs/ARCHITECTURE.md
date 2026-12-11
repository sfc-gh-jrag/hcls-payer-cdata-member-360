# Architecture

![Member 360 reference architecture](architecture.png)

Member 360 is one Snowflake database, `MEMBER_360`, organized as a data product: a shared core that every
division uses, derived products per division, and an operating layer that governs and serves it. Data moves
left to right through dynamic tables with a 1-minute target lag, so a new event reaches the app in about a
minute without any orchestration code.

The app's **Architecture** tab shows the same picture with live data flow; click any box for its objects. For
slides and briefs, [architecture.html](architecture.html) is a one-page, Snowflake-branded version built with the
official icon set (regenerate with `python3 scripts/gen_architecture_html.py`).

## Data path

| Step | What happens | Main objects |
|---|---|---|
| 1. Sources | Eligibility, claims (with versions), pharmacy, labs, prior auths, care gaps, notes; a hospital ADT stream; PBM batch files; calls, faxes, PDFs and telehealth video; CRM and portal identity records | `scripts/gen_assets*.py`, `sql/01_raw_synthetic.sql`, `sql/01b_storylines.sql` |
| 2. Land | Raw data lands as received. Files stay on internal stages as FILE objects. Lakehouse Iceberg tables can be read in place through a catalog integration (pattern shown; the demo loads its synthetic feeds into `LANDING`) | `LANDING.*`, `CORE.DOCS_STAGE` / `AUDIO_STAGE` / `VIDEO_STAGE` / `POLICY_STAGE`, `LANDING.BATCH_DROP` |
| 3. Master identity | Every person record from every source is normalized, blocked and scored (Jaro-Winkler on name, DOB, ZIP, phone, email), then auto-linked, auto-separated or sent to a steward | `IDENTITY.SOURCE_PERSON`, `MATCH_SCORE`, `MATCH_DECISION`, `GOLDEN_ID_LINK`, `STEWARD_DECISION` |
| 4. AI-powered data engineering | Cortex AI functions run inside the pipeline and turn files into rows: `AI_TRANSCRIBE` for call audio and telehealth video, `AI_PARSE_DOCUMENT` and `AI_EXTRACT` for faxes and PDFs, `AI_COMPLETE` with a JSON schema for member signals (risk, social barriers, next best action, with source file and model), and `AI_MULTI_EMBED` (TwelveLabs Marengo) for native video clip embeddings | `CORE.MEDIA_TRANSCRIPT`, `DOC_TEXT`, `DOC_EXTRACT`, `MEMBER_SIGNAL`, `VIDEO_SEGMENT` |
| 5. Core data product | Clean, conformed member data in Snowflake-managed Iceberg dynamic tables, with full history: SCD2 address and PCP, bitemporal claim versions, coverage spans, demographics, providers | `CORE.MEMBER`, `ENROLLMENT_SPAN`, `MEMBER_DEMOGRAPHIC`, `PROVIDER`, `CLAIM_VERSIONED`, `RX_FILL`, `LAB_RESULT`, `PRIOR_AUTH`, `CARE_GAP`, `ENCOUNTER_EVENT`, `CARE_NOTE`, `MEMBER_ADDRESS_SCD2`, `MEMBER_PCP_SCD2`; `PRODUCT.CONTRACT`, `CHANGELOG`, `QUALITY_SCORECARD` |
| 6. Derived data products | Each division consumes the core through its own semantic view, agent and skill. Divisions build on core; nothing is copied | `DERIVED_CARE_MGMT`, `DERIVED_UM`, `DERIVED_QUALITY` |
| 7. Context layer | The business meaning agents and the app reason over: semantic views for the core and each division, Cortex Search over all member evidence (filterable by member and Part 2) and the medical policies, the Business Ontology in Cortex Sense, and one bitemporal timeline across every lane. The care management and UM semantic views include the timeline with each event's source ID (claim, ADT event, auth, fill, lab, note, or the file behind an AI signal), so an agent can resolve any ID and traverse to the events around it; Part 2 row access applies to the timeline as well | `CORE.SV_MEMBER_360_CORE`, `DERIVED_CARE_MGMT.SV_CARE_MANAGEMENT`, `DERIVED_UM.SV_UTILIZATION_MGMT`, `DERIVED_QUALITY.SV_STARS_QUALITY`; `CS_MEMBER_EVIDENCE`, `CS_POLICIES`; `MEMBER_360.CONTEXT` (ontology); `CORE.MEMBER_TIMELINE` |
| 8. Use it | The app, Cortex Agents, Salesforce via MCP, other Iceberg engines, the Internal Marketplace. The app reads app-shaped tables clustered by member through an interactive warehouse (`APP.MEMBER_CARD`, `MEMBER_TIMELINE`, `MEMBER_SIGNAL`, `STEWARD_QUEUE`; `M360_INTERACTIVE_WH`) | `APP.MEMBER360_APP`, agents below, `sql/optional/13_internal_listing.sql` |

## Schemas

| Schema | Layer | Holds |
|---|---|---|
| `LANDING` | Foundation | Sources as received, and streaming events (ADT, portal) |
| `IDENTITY` | Foundation | Member mastering and the steward queue |
| `CORE` | Foundation | Golden member and domains (Iceberg), files, AI context, Cortex Search, shared agent tools, `ACTION_LOG`, `SV_MEMBER_360_CORE`, `STEWARD_AGENT`, `MEMBER_360_FRONT_DOOR` |
| `DERIVED_CARE_MGMT` | Derived | Care management semantic view, `CARE_MGMT_AGENT`, `CARE_MGMT_SF_AGENT`, outreach skill |
| `DERIVED_UM` | Derived | UM semantic view, `UM_AGENT`, re-review skill |
| `DERIVED_QUALITY` | Derived | Stars semantic view, `STARS_AGENT`, close-gap skill |
| `PRODUCT` | Operating | Contract, changelog, quality scorecard, de-identified share views |
| `ADMIN` | Operating | Tags, masking and row access policies, persona entitlements, budget, live scenarios, pause/resume |
| `APP` | Operating | The app service and its serving tables |
| `CONTEXT` | Operating | Cortex Sense workspace for the Business Ontology |

## SQL scripts

`install.sh` runs these in order; every one is re-runnable.

| Script | Creates |
|---|---|
| `00_foundation.sql` | Database, schemas, warehouses, resource monitor, budget, tags, roles |
| `01_raw_synthetic.sql` | 5,000 synthetic members plus the 4 storyline members: claims, Rx, labs, auths, gaps, notes |
| `01b_storylines.sql` | Provider directory, enrollment spans, demographics; 24 months of storyline history |
| `02_stages.sql` | Encrypted stages for documents, policies, audio, video and batch drops |
| `03_spine.sql` | Member mastering and the steward queue |
| `04_domains.sql` | Iceberg dynamic tables (SCD2, bitemporal claims) and the file registry |
| `05_context.sql` | AI extraction, Cortex Search, video and member embeddings, the timeline |
| `06_live.sql` | Scenarios S1-S9, `LIVE_TICK`, `RESET_DEMO`, steward decisions, the latency view |
| `07_serving.sql` | `APP.*` serving tables and the interactive warehouse |
| `08_governance.sql` | PHI tag masking, Part 2 and LOB row access, persona grants |
| `09_semantic_views.sql` | Core and division semantic views |
| `10_agent_tools.sql` | Snapshot and identity tools, propose-only actions, `ACTION_LOG`, `REFINE_ACTION`, skill stages |
| `11_agents.sql` | Team agents and `MEMBER_360_FRONT_DOOR` |
| `12_product.sql` | Contract, changelog, data metric functions, quality scorecard, cost attribution |
| `14_app_grants.sql` | `M360_ADMIN` as app owner, caller grants, the policy binding snapshot the app reads |
| `16_event_drilldown.sql` | Event history behind the timeline drill-through |
| `17_actions_rest.sql` | Action channels, `CORE.APP_SETTING`, Cortex Agents REST caller grants |
| `19_file_serving.sql` | `CORE.READ_STAGE_FILE`, so the app streams PDFs, audio and video from stages |
| `20_pause_resume.sql` | `ADMIN.PAUSE()` and `ADMIN.RESUME()` |
| `21_demo_clock.sql` | `ADMIN.DEMO_CLOCK`, `ADMIN.REFRESH_DEMO_DATA(target)` and `ADMIN.SHIFT_TEXT_DATES`: keep the history leading up to today |
| `optional/13_internal_listing.sql` | Internal Marketplace listing (not run by the installer) |
| `optional/17_salesforce_mcp.sql` | Salesforce executor agent and grants (`--sf-mcp-server ...`) |
| `optional/18_cowork_profile.sql` | Member 360 profile in Snowflake CoWork (`--with-cowork`) |
| `live/15_release_v1_1.sql` | Additive v1.1 release, run during the demo to show product versioning |

## Agents

| Agent | Schema | Model | Used by |
|---|---|---|---|
| `CARE_MGMT_AGENT` | `DERIVED_CARE_MGMT` | claude-sonnet-4-6 | Care manager |
| `UM_AGENT` | `DERIVED_UM` | claude-sonnet-4-6 | UM clinician |
| `STARS_AGENT` | `DERIVED_QUALITY` | claude-sonnet-4-6 | Quality analyst |
| `STEWARD_AGENT` | `CORE` | claude-sonnet-4-6 | Data steward |
| `MEMBER_360_FRONT_DOOR` | `CORE` | claude-sonnet-4-6 | Product owner; routes across the others |
| `CARE_MGMT_SF_AGENT` | `DERIVED_CARE_MGMT` | claude-haiku-4-5 | Creates the approved Salesforce record (optional) |

On the same member question, `auto` (claude-opus-5-5) took 13.3 s, Sonnet 4.6 8.8 s and Haiku 4.5 7.8 s, so
team agents use Sonnet 4.6. The app calls agents through the Cortex Agents REST API (`agent:run`, streamed,
with threads) and sends the on-screen member and the reviewer's role with every question.

## Who runs as whom

| Surface | Runs as | Effect |
|---|---|---|
| App data panels | The selected persona's role, in a pooled session with `USE SECONDARY ROLES NONE` | Masking and row access follow the persona |
| Agents | The signed-in user, through caller's rights (the app owner holds `GRANT CALLER` on each agent and tool) | Agents see what that user's role allows |
| Salesforce | The signed-in user's own Salesforce OAuth token | Records are created as that person |

## Actions

Next best actions arrive in `CORE.ACTION_LOG` already proposed (`SOURCE = 'RECOMMENDED'`, once per member and
action type). A reviewer approves, rejects or refines them: a manual edit, or the persona's agent rewriting
the action from a comment. `CORE.REFINE_ACTION` keeps every prior version in `CORE.ACTION_REVISION`. Approved
actions of a Salesforce type (`CORE.ACTION_CHANNEL`) become a Salesforce Task or Case; the record ID is stored on
`ACTION_LOG.EXTERNAL_ID`.

## Iceberg

The 13 core domain tables are Snowflake-managed Iceberg dynamic tables (`CATALOG = 'SNOWFLAKE'`,
`EXTERNAL_VOLUME = 'SNOWFLAKE_MANAGED'`): open Parquet files with Iceberg metadata. Other engines such as
Spark or Trino can read the same files in place through the Horizon Iceberg REST catalog, under the same
policies; nothing is exported. Going the other way, existing lakehouse Iceberg tables can be linked through a
catalog integration and queried without COPY; the demo shows the pattern but loads synthetic data.

## Demo clock

The synthetic data and files are written as of `ADMIN.DEMO_CLOCK.BASE_DATE` (2026-12-01). `ADMIN.REFRESH_DEMO_DATA`
(run at the end of every install and by `./install.sh refresh`) moves the data so it runs through today:

1. Nothing is cleared: Refresh is separate from Reset (`ADMIN.RESET_DEMO`), as in the Voice agent demo. Live and scenario events, approvals and steward decisions move with everything else. The procedure runs with its owner's rights, so the app's **Refresh** button can call it as `M360_ADMIN`.
2. In one transaction: every `DATE` and `TIMESTAMP` column of the non-dynamic base tables in `LANDING`, `IDENTITY`, `CORE` and `ADMIN` moves by the same number of days, except birth dates and values already dated today; dates written inside notes, transcripts, parsed documents, AI extracts, signals, search chunks, state text and the live feed move too (`SHIFT_TEXT_DATES`: ISO, `MM/DD/YYYY` and `Month D, YYYY` forms, last ~5 years only, never inside a file name).
3. The clock records the new date and the total shift; the serving tables are refreshed, which cascades through the core and AI dynamic tables.

`PROCESS_MEMBER_FILE` applies the clock's total shift to the text it extracts, so re-running a file scenario after a
refresh stays consistent. Ages are computed from birth dates against `CURRENT_DATE()`, so they grow naturally.

## Design notes

- Timeline and `APP.*` dynamic tables use `REFRESH_MODE = FULL`: their inputs carry row access policies whose entitlement check uses a subquery, which incremental refresh can't track.
- Rows marked Part 2 (`IS_PART2`) are excluded from shared embeddings and filtered in search.
- `LANDING.*.HIDDEN_TRUTH_ID` is ground truth for scoring mastering accuracy only and stays masked from every consumer.
- Synthetic generation uses `RANDOM()`, so background counts vary per install; storyline rows are fixed.
- Known gap: `APP.MEMBER_TIMELINE` carries only `RAP_PART2` (one row access policy per table), so the LOB-scoped quality analyst can't open a non-MA member's card but can still count that member's timeline events. The fix is a combined Part 2 + LOB policy on the timeline.
- Warehouse routing for the app (interactive versus standard): [app_warehouse_routing.md](app_warehouse_routing.md).
