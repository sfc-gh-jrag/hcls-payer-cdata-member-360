# Member 360 on Snowflake

One governed, multimodal, time-aware view of every health plan member, built entirely in Snowflake. It
masters member identity across sources, keeps claims, pharmacy, labs, authorizations, care gaps, notes,
calls, faxes and telehealth video in open Iceberg tables, turns the unstructured files into facts with
Cortex AI, and serves it all to people, agents and other systems under one set of governance policies.
All member data is synthetic and fictional (Keystone Health Plan, Pennsylvania).

```
 Sources                 Snowflake account (MEMBER_360)                                     Consumers
 claims, Rx, labs  ─┐   ┌────────────────────────────────────────────────────────────┐   ┌─ Member 360 app (App Runtime)
 ADT stream        ─┤   │ Land ─► Master identity ─► Data products ─► AI context ─► Serve │   ├─ Cortex Agents (care, UM, Stars)
 calls, faxes,     ─┤──►│        (golden ID)       core (Iceberg)   transcribe,   fast   │──►├─ Semantic views
 video             ─┤   │                          + 3 derived      extract,             │   ├─ Salesforce via MCP (optional)
 CRM, portal       ─┤   │                                           search               │   ├─ Other engines (Iceberg)
 lakehouse Iceberg ─┘   │ Horizon: tag masking, 42 CFR Part 2 and LOB row access, DMFs  │   └─ Internal Marketplace
                        └────────────────────────────────────────────────────────────┘
```

## Quickstart (about 15 minutes, mostly waiting)

```bash
git clone https://github.com/Snowflake-Solutions/sf-hcls-solutions-incubator.git
cd sf-hcls-solutions-incubator/solutions/hcls-payer-cdata-member-360/demo
./install.sh doctor -c <connection>     # checks prerequisites, with a fix line for anything missing
./install.sh -c <connection>            # installs everything and prints the app URL
```

The installer checks prerequisites, creates the data, uploads the files, runs the AI steps, applies governance,
creates the agents and deploys the app. Every step can be re-run: if it stops, fix what it reports and run the
same command again. Logs go to `.deploy-logs/`. Using Cortex Code? Point it at this folder and ask it to install;
[AGENTS.md](AGENTS.md) tells it what to ask you first.

## What you need

| | |
|---|---|
| Snowflake | One account with Cortex AI functions (`AI_TRANSCRIBE`, `AI_PARSE_DOCUMENT`, `AI_EXTRACT`, `AI_COMPLETE`, `AI_MULTI_EMBED`), Cortex Search, Cortex Agents, Snowflake-managed Iceberg tables, interactive warehouses and Snowflake App Runtime. Built and tested on AWS US West 2; in other regions the installer offers to turn on cross-region inference. |
| Snowflake access | A user who can use `ACCOUNTADMIN` (or set `ADMIN_ROLE`). The installer creates its own roles; the app is owned by `M360_ADMIN`. |
| Your machine | Snowflake CLI 3.14+ (`pip install snowflake-cli`) and Python 3.9+. No Node.js: the app builds on Snowflake. |
| Optional | An external Salesforce MCP server in the account, for **Approve & send** to Salesforce (see [docs/CUSTOMIZE.md](docs/CUSTOMIZE.md#salesforce)). |

## Everyday commands

| Command | What it does |
|---|---|
| `./install.sh -c <conn>` | Install, or re-run after a fix (idempotent) |
| `./install.sh doctor -c <conn>` | Check prerequisites only |
| `./install.sh status -c <conn>` | App, warehouse and dynamic table state |
| `./install.sh reset -c <conn>` | Clear scenario and live events; keeps the baseline history (same as **Reset** in the app) |
| `./install.sh refresh -c <conn> [--as-of YYYY-MM-DD]` | Move every date so the history leads up to today (or the given day); clears nothing (same as **Refresh** in the app). See [Keeping the data current](#keeping-the-data-current) |
| `./install.sh pause` / `resume -c <conn>` | Suspend everything between demos so you pay for storage only, then bring it back (resume within 1 day) |
| `./install.sh -c <conn> --only-app` | Redeploy only the app |
| `./install.sh uninstall -c <conn>` | Drop everything the installer created and nothing else. Asks you to confirm |

Options: `--user <name>` grants the demo roles to another presenter; `--sf-mcp-server`, `--sf-integration`,
`--sf-org-url` connect Salesforce; `--with-cowork` adds a Member 360 profile to Snowflake CoWork; `-y` skips
confirmations. `./install.sh --help` lists everything.

## The demo

Four storyline members carry the story, each with 24 months of history across every timeline lane:

| Member | Profile | What to show |
|---|---|---|
| M-100482 Maria Lopez | Medicare Advantage, type 2 diabetes losing control | Refill gap and call audio turned into a next best action; a portal registration that needs a data steward |
| M-221940 James Carter | MA D-SNP, heart failure, two admissions | ADT admit and discharge streaming in; a faxed auth packet read by AI; approve a home health referral into Salesforce |
| M-310075 Aisha Khan | Commercial, high-risk pregnancy | Telehealth video transcribed and searchable; a new lab result in Live mode |
| M-415502 Robert Nguyen | Medicaid, depression and opioid use disorder | 42 CFR Part 2: the care manager can't see his substance use records; the UM clinician can |

Switch the persona in the header and the same screen changes: masking, row access and agents all follow the
Snowflake role. Turn on **Live** to push a new event to a storyline member every 20 seconds.

## Keeping the data current

The synthetic data is written as of 1 December 2026. Every install ends by calling
`MEMBER_360.ADMIN.REFRESH_DEMO_DATA`, which moves every date forward so the 24-month storylines lead up to the day
you install: run it in December 2027 and Maria's history runs to December 2027, with the same intervals and story.
Before a demo on a later day, click **Refresh** in the app header (it shows how many days the data is behind), or run
`./install.sh refresh -c <conn>` (or `CALL MEMBER_360.ADMIN.REFRESH_DEMO_DATA('');`).
To rehearse for a specific day, pass `--as-of 2027-12-15` to install or refresh.

- What moves: every date and timestamp in the base tables, and dates written inside notes, transcripts, parsed documents, AI extracts, search chunks and the live feed. Dynamic, Iceberg and app tables recompute from them within about a minute.
- What stays: birth dates (members age with the calendar), file names, the PDF, audio and video files themselves, and product metadata. Re-processing a file in a scenario applies the same shift to its text.
- **Refresh and Reset are separate.** Refresh only moves dates: live and scenario events, approvals and steward decisions are kept and move with everything else. Reset (`./install.sh reset` or **Reset** in the app) clears those and doesn't touch dates. A refresh runs in one transaction, only moves forward, and can be repeated safely; `ADMIN.DEMO_CLOCK` shows how far the data runs.
- The dates spoken in the call recordings and printed in the PDFs themselves don't change; the app shows the shifted dates from the extracted text.

## Docs

- **[docs/DEMO_GUIDE.md](docs/DEMO_GUIDE.md): how to demo this to a customer.** The story, a prep checklist, persona matrix, scene-by-scene clicks and talk track, 15/30/45-minute cuts, questions to expect, and recovery.
- [docs/QUICKSTART.md](docs/QUICKSTART.md): the install step by step, with what each step creates
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): layers, objects, data flow, Iceberg, who runs as whom; [docs/architecture.html](docs/architecture.html) is a one-page branded diagram for slides and briefs
- [docs/CUSTOMIZE.md](docs/CUSTOMIZE.md): your own data, Salesforce, models, personas, and the path to production
- [docs/SIZING_AND_COST.md](docs/SIZING_AND_COST.md): measured credits and how they scale
- [docs/SECURITY.md](docs/SECURITY.md): what the installer is allowed to do, data handling, and governance
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md): fixes for the errors you are most likely to hit
- [docs/INCUBATOR_ONBOARDING.md](docs/INCUBATOR_ONBOARDING.md): conventions followed and the catalog entry for the HCLS incubator
- [app/README.md](app/README.md): working on the app

## Layout

```
demo/
├── install.sh          one-command install, day-2 commands and uninstall
├── AGENTS.md           instructions for coding agents asked to install this
├── sql/                numbered, re-runnable SQL (00-20) run in order by install.sh; optional/ and live/ are opt-in
├── app/                Snowflake App Runtime app (Next.js)
├── agents/skills/      SKILL.md files the Cortex Agents use
├── assets/             synthetic PDFs, call audio, video and medical policies uploaded to stages
├── ontology/           Cortex Sense scope for the Business Ontology (rebuilt with the context-builder skill)
├── scripts/            regenerate the synthetic files (gen_assets*.py) and the architecture diagram (gen_architecture_html.py)
└── docs/
```

## Notes

- This is a reference solution and demo, not a certified clinical product. All data is synthetic; it is not validated for clinical decision-making.
- Cost: a full install uses about 2 credits. Idle, the 1-minute dynamic table refresh keeps a warehouse busy; run `./install.sh pause` between demos. See [docs/SIZING_AND_COST.md](docs/SIZING_AND_COST.md).
- Object names are fixed (`MEMBER_360`, `M360_*` warehouses and roles). To install two copies in one account, find and replace the prefix.
- License: see [LICENSE](LICENSE) (Apache 2.0).
