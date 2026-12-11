# Demo guide

How to demo Member 360 to a health plan audience: the story, how to prepare, what to click and say, and how to
recover if something misbehaves. Everything here uses the four storyline members and the scripted scenarios
that `install.sh` creates.

Watch [the 5-minute SE walkthrough](video/member360-se-demo-walkthrough.mp4) first: it follows the scenes below on an
installed app, with the clicks and the talk track for each.

## The story in one minute

A health plan knows a lot about each member, but it is scattered: claims in one system, pharmacy in another,
the hospital's admit feed somewhere else, and the most useful facts locked in call recordings, faxes and
telehealth video. Each source has its own member ID, and each team builds its own copy. Member 360 shows one
governed product instead:

1. **Activate data.** Every source lands in Snowflake, identities are matched into one member, and AI turns calls, faxes and video into facts on a single timeline.
2. **Enable insights and actions.** Each team gets the same member through its own lens and its own agent, with next best actions already proposed for a human to approve, refine or reject, and send to Salesforce.
3. **Govern and transform.** One set of policies decides what each role sees, including 42 CFR Part 2, in the app, the agents and every other engine.

## Prepare (15 minutes before)

| When | Do | Why |
|---|---|---|
| Day before | `./install.sh status -c <conn>` | Everything should show running; if paused, `./install.sh resume -c <conn>` |
| Day before | `./install.sh refresh -c <conn>`, or **Refresh** in the app header | Moves the history so it leads up to the demo day (skip if you installed today). The button shows how many days behind the data is |
| Day before | Open the app URL and sign in as the presenter | First sign-in asks for consent |
| 15 min before | `ALTER WAREHOUSE M360_INTERACTIVE_WH RESUME;` | Warm cache for sub-100 ms panels (1-hour minimum billing) |
| 10 min before | `./install.sh reset -c <conn>`, then wait 2 minutes | Clears earlier scenario and live events; keeps the baseline history |
| 10 min before | Open Maria Lopez in **Enable Insights & Actions** once | Generates her role brief and proposed actions so the first click is fast |
| 5 min before | Ask her agent one question | Warms the agent path |
| If using Salesforce | Approve one action, check the Task appears | Confirms your Salesforce sign-in (CoWork > Connectors) |
| After | `./install.sh pause -c <conn>` | Storage cost only until the next demo (resume within 1 day) |

Keep a second browser tab on the **Architecture** tab: it is the best recovery screen.

## Personas

Switch persona in the header. The app opens a session in that Snowflake role, so masking and row access change on
the same screen; nothing is filtered in the UI.

| Persona | Role | Sees | Agent |
|---|---|---|---|
| Care manager (Jordan R.) | `M360_CARE_MANAGER` | All lines of business; no 42 CFR Part 2 records | `CARE_MGMT_AGENT` |
| UM clinician (Dr. Priya S.) | `M360_UM_CLINICIAN` | All lines of business, including Part 2 records | `UM_AGENT` |
| Quality analyst (Marcus T.) | `M360_QUALITY_ANALYST` | Medicare Advantage only (1,252 members); names masked, birth year only | `STARS_AGENT` |
| Member services (Rosa M.) | `M360_MEMBER_SERVICES` | Identity and coverage; clinical detail shows `[clinical detail restricted]` | none |
| Data steward (Kevin L.) | `M360_DATA_STEWARD` | Identity data and the match queue; no clinical data | `STEWARD_AGENT` |
| Product owner | `M360_ADMIN` | Everything, for operating the product | `MEMBER_360_FRONT_DOOR` |

## Scenarios

Run from the header (**Live**) or from SQL (`CALL MEMBER_360.ADMIN.RUN_SCENARIO('S1')`). Evidence shows in the app
within about a minute (dynamic table lag).

| ID | What happens | Member | Shows |
|---|---|---|---|
| S1 | Hospital admit and discharge streamed | James Carter | Streaming ingest; ADT lane; transitions-of-care action |
| S2 | PBM adherence file dropped and loaded | several | Batch ingest next to streaming |
| S3 | Call recording transcribed and read | Maria Lopez | AI_TRANSCRIBE; social barriers become signals |
| S4 | Claim adjusted to version 2 ($18,400 -> $21,650) | storyline | Bitemporal history: what we knew, and when |
| S5 | Portal registration as "Maria Lopez-Diaz" | Maria Lopez | Identity match scored and sent to the steward |
| S6 | Urine protein 410 mg/24h | Aisha Khan | New lab result triggers a pregnancy risk signal |
| S7 | Appeal letter processed | Robert Nguyen | Part 2 document: visible to UM, hidden from care |
| S8 | Faxed auth packet read | James Carter | AI_PARSE_DOCUMENT and AI_EXTRACT on a fax |
| S9 | Telehealth video transcribed | Aisha Khan | Video becomes searchable evidence |

Complete S5 by approving the match as the data steward, or with
`CALL MEMBER_360.ADMIN.STEWARD_DECIDE('PORTAL:P-77120','STEWARD_APPROVED','reason');`. Timing per scenario:
`SELECT * FROM MEMBER_360.ADMIN.SCENARIO_LATENCY;` (stream and batch 7-23 s end to end; AI scenarios 17-68 s).

**Live** pushes one scripted event every 20 seconds to a storyline member (fills, labs, ED visits, notes,
claims; 25 in total, never repeated until Reset).

## Scene by scene (30 minutes)

### 1. The problem (2 min)

Open **Architecture**. "Your member data lives in a dozen systems, each with its own ID. Here is the same data as
one product." Point at the flow: land, master identity, AI-powered data engineering (calls, faxes and video become
rows), core and derived data products, the context layer (semantic views, Cortex Search, business ontology), governed
throughout.

### 2. Activate data (8 min)

- Open **Activate Data**, pick **Maria Lopez**. Walk the timeline lanes: claims, pharmacy with the refill gap, A1c labs, the missed eye exam, the call. Use the time filter to zoom to the last 6 months.
- Click the call on the timeline: play the audio, then show the transcript and what AI pulled out of it (no ride to the eye doctor, cost worries). "Nobody typed this in."
- Turn on **Live**. A new event pulses onto a timeline within about a minute.
- Run **S5** and switch to the data steward: the portal record "Maria Lopez-Diaz" is in the match queue with its scores. Approve it.

### 3. Enable insights and actions (10 min)

- As the care manager, open **Enable Insights & Actions** for **James Carter**. The role brief summarizes his heart failure and two admissions; next best actions are already proposed.
- Refine one action with a comment ("make it a nurse call within 48 hours"); the agent rewrites it and keeps the earlier version.
- Approve a home health referral. With Salesforce connected it becomes a Case; click the record link.
- Ask the agent a question about James. It already knows which member you are looking at, and it streams its reasoning as it works.
- Ask it to traverse: "Tell me about claim CLM-S117 and every event connected to it." The semantic views carry the member timeline with every event's source ID, so the agent resolves the claim and walks to the same-day lab, the care note two days later and the refills that followed.

### 4. Govern and transform (8 min)

- Open **Robert Nguyen** as the care manager: his substance use treatment records are not there. Switch to the UM clinician: they are. "That's 42 CFR Part 2, enforced by a row access policy, not by the app."
- Switch to the quality analyst: names are masked, birth year only, and only Medicare Advantage members are visible.
- Open **Govern & Transform**: policy bindings, dynamic table health and freshness, the data contract and quality checks.
- Back on **Architecture**: the same policies apply to agents, semantic views and other Iceberg engines.

### 5. Close (2 min)

"One product, built once, governed once, used by every team and every tool." Hand over to next steps.

## Shorter and longer cuts

| Cut | Keep |
|---|---|
| 15 minutes | Scene 1; scene 2 (Maria's timeline and call only); scene 3 (approve one action); scene 4 (Robert, care vs UM) |
| 30 minutes | All five scenes as above |
| 45 minutes | Add S1 and S8 for James (stream plus fax), S9 video for Aisha, the steward agent, the Business Ontology in Cortex Sense, and `sql/live/15_release_v1_1.sql` to show a non-breaking product release |

## Questions to expect

| Question | Answer |
|---|---|
| Is this real data? | No. All members, files and recordings are synthetic. The history is moved forward so it always leads up to today. |
| How fresh is it? | Dynamic tables with a 1-minute target lag; the app shows freshness per panel. |
| Do we have to move our lakehouse? | No. The core tables are Iceberg, and existing Iceberg tables can be read in place through a catalog integration. |
| Can our Spark jobs read it? | Yes, the same Iceberg files through the Horizon catalog, under the same policies. |
| Is the agent allowed to act? | It proposes; a person approves. Salesforce records are created with that person's own Salesforce login. |
| What does it cost? | About 2 credits to install; see [SIZING_AND_COST.md](SIZING_AND_COST.md). |
| How do we get from demo to production? | [CUSTOMIZE.md](CUSTOMIZE.md): swap the sources, keep the layers. |

## If something goes wrong

| Symptom | Recovery |
|---|---|
| Panels slow on first click | The interactive warehouse is cold; resume it, or carry on (it falls back to `M360_APP_WH`). |
| A scenario's evidence doesn't appear | Wait one more minute (dynamic table lag), then refresh. |
| Agent answer is slow | Normal first call is 5-10 s; the pane streams progress. Move on and come back. |
| "Salesforce not connected" | Connect once in CoWork > Connectors, then **Retry** on the action. |
| Things look out of order | `./install.sh reset -c <conn>`, wait 2 minutes. Reset clears events and approvals; it doesn't change dates |
| Dates look old ("Refresh" shows days behind) | Click **Refresh**; it moves dates forward and keeps everything else |

More fixes: [TROUBLESHOOTING.md](TROUBLESHOOTING.md).
