# Member 360: overview

**Segment:** Payer · **Function:** Clinical and member data (`cdata`) · **Packaging:** demo packaged as bounded scripts (`demo/`)

## The problem

A health plan's view of a member is split across eligibility, claims, pharmacy, labs, utilization management,
care management and member services systems, each with its own member ID. The facts that explain risk (no ride to
appointments, cost worries, living alone, a recent ED visit) are often only in call recordings, faxes, notes and
telehealth video. Every team rebuilds its own copy, governance is applied per copy, and agents have no single,
governed place to look.

## What the solution shows

- **One member, mastered.** Records from every source are matched into a golden member ID, with a data steward queue for the uncertain matches.
- **One governed data product.** A core product in open Iceberg tables with full history (SCD2 and bitemporal claims), and derived products for care management, utilization management and Stars, built on the core rather than copied from it.
- **AI-powered data engineering.** Cortex AI functions run inside the pipeline: `AI_TRANSCRIBE` for calls and telehealth video, `AI_PARSE_DOCUMENT` and `AI_EXTRACT` for faxes and PDFs, `AI_COMPLETE` for member signals and next best actions, and `AI_MULTI_EMBED` for native video clip embeddings.
- **A context layer for agents.** Semantic views for the core and each division, Cortex Search over all member evidence and medical policies, and a Business Ontology in Cortex Sense, so every agent shares one meaning of a member, a gap or a risk.
- **Agents with a human in the loop.** Team agents (care, UM, Stars, steward) answer questions about the member on screen; proposed actions are approved, refined or rejected by a person, and approved ones can become Salesforce Tasks or Cases through an MCP connector.
- **Governance everywhere.** Tag-based masking, 42 CFR Part 2 and line-of-business row access, data quality checks and a data contract apply in the app, the agents, semantic views and other Iceberg engines alike.
- **Live.** Streaming and batch scenarios land new events that reach the app within about a minute.

## Snowflake capabilities

Snowflake-managed Iceberg tables, dynamic tables, Snowpipe-style streaming and batch landing, Cortex AI functions
(`AI_TRANSCRIBE`, `AI_PARSE_DOCUMENT`, `AI_EXTRACT`, `AI_COMPLETE`, `AI_MULTI_EMBED`), Cortex Search, Cortex Agents
(REST API, threads, skills), semantic views, Cortex Sense (Business Ontology), Horizon tag-based masking and row
access policies, data metric functions, interactive warehouses, Snowflake App Runtime, external MCP servers
(Salesforce), Snowflake CoWork profiles, Internal Marketplace, budgets and resource monitors.

## Who it is for

| Audience | Why it matters |
|---|---|
| Chief data / analytics officer | One governed member product instead of a copy per team |
| VP care management, UM, Stars | Their own lens, agent and next best actions over the same member |
| Privacy and compliance | Part 2 and masking enforced by the platform, in every tool |
| Data and platform engineering | Open Iceberg tables, declarative pipelines, no copies |

## Get started

Everything is in [`demo/`](demo/README.md): `./install.sh -c <connection>` installs it in about 15 minutes, and
[`demo/docs/DEMO_GUIDE.md`](demo/docs/DEMO_GUIDE.md) is the presenter's guide.
