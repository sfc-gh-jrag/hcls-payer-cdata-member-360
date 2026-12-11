# Customize and take it to production

Member 360 is built so that the layers stay the same while the sources change. This guide covers the usual
customizations for a customer proof of concept, then the steps from demo to production.

## Use your own data

Replace one source at a time; everything downstream picks it up on the next dynamic table refresh.

| Source | Demo table(s) | Replace with |
|---|---|---|
| Eligibility and enrollment | `LANDING.ELIG_MEMBER`, `LANDING.ENROLLMENT_SPAN` | Your 834 feed or eligibility extract |
| Providers and PCP | `LANDING.PROVIDER`, `LANDING.PCP_ASSIGNMENT` | Provider directory and attribution |
| Medical claims | `LANDING.MED_CLAIM` (versioned, with `LOADED_TS`) | Claims with adjustment versions and load dates, so the bitemporal history works |
| Pharmacy | `LANDING.RX_CLAIM`, `LANDING.PBM_MEMBER`, PBM files on `LANDING.BATCH_DROP` | PBM claims and adherence files |
| Labs | `LANDING.LAB_RESULT` | Lab results with LOINC codes |
| Prior auths and care gaps | `LANDING.PRIOR_AUTH`, `LANDING.CARE_GAP` | UM system and quality engine output |
| Notes and addresses | `LANDING.CARE_NOTE`, `LANDING.ADDRESS_HISTORY` | Care management notes; address history |
| Hospital events | `LANDING.ADT_EVENT` (stream) | Your ADT feed (Snowpipe Streaming or Openflow) |
| Identity sources | `LANDING.CRM_CONTACT`, `LANDING.PORTAL_IDENTITY_EVENT`, plus the source keys above, feeding `IDENTITY.SOURCE_PERSON` | Every system that holds a person record |
| Files | `CORE.DOCS_STAGE`, `AUDIO_STAGE`, `VIDEO_STAGE`, `POLICY_STAGE` | Your faxes, call recordings, telehealth video and medical policies (file names must carry the member ID and date, or adjust the registry in `04_domains.sql`) |
| Lakehouse tables | n/a | Existing Iceberg tables, linked through a catalog integration and read in place; point the `LANDING` views at them instead of copying |

Keep the column names the downstream scripts expect, or add a view in `LANDING` that maps your columns to them.
Real member data means real PHI: install into an account approved for it, and review the tags in
`08_governance.sql` against your column list before loading.

## Salesforce

Approve & send uses an external MCP server for Salesforce that an account admin creates once (Snowflake
documentation: external MCP servers). Then:

```bash
./install.sh -c <connection> --sf-mcp-server <DB>.<SCHEMA>.<SERVER> --sf-integration <OAUTH_INTEGRATION> \
  --sf-org-url https://<org>.my.salesforce.com
```

Which action types go to Salesforce, and as what record, is data in `CORE.ACTION_CHANNEL` (`SF_OBJECT` = `Task` or
`Case`, plus field guidance in `SF_HINT`). Edit that table to change the mapping; no code change is needed.

## Personas and entitlements

- Add or change what a role sees in `ADMIN.PERSONA_ENTITLEMENT` (LOB, Part 2, identifiers, clinical detail). Policies read this table, so no policy change is needed.
- Add a persona to the app in `app/lib/personas.ts` (label, Snowflake role, agent) and grant the role in `08_governance.sql`.
- Map to the customer's real roles by granting their roles the `M360_*` roles, or by renaming.

## Agents, models and skills

- Agent specs are in `11_agents.sql` (team agents) and `sql/optional/17_salesforce_mcp.sql` (Salesforce executor). Change `models: orchestration:` to try another model, and the `budget` to cap time and tokens.
- Skills are Markdown in `agents/skills/<name>/SKILL.md`, uploaded to each division's `SKILL_STAGE`. Edit and re-run install.
- The role brief and proposed actions use `AI_COMPLETE` in `app/app/api/member/[id]/brief/route.ts`.

## Branding

- App name, plan name and colors: `app/app.yml` (label), `app/components/m360/shell.tsx` (header), `app/app/globals.css` (theme).
- The synthetic plan is "Keystone Health Plan" in Pennsylvania; change names in `01_raw_synthetic.sql` and `scripts/gen_assets*.py` (then `--regen-assets`).

## From demo to production

1. **Environments.** Keep the numbered SQL as the source of truth and run it per environment (dev, test, prod) from CI with the Snowflake CLI, or move it to DCM projects or dbt. Parameterize the database and warehouse names (today they are fixed).
2. **Ingestion.** Replace the synthetic `INSERT`s with Snowpipe, Snowpipe Streaming or Openflow for each source; keep `LANDING` as received.
3. **Identity.** Tune blocking keys and match thresholds in `03_spine.sql` on a labeled sample; staff the steward queue.
4. **Freshness.** Set `TARGET_LAG` per domain from the business need (minutes for ADT, hours for coverage), and fold the row access checks so the timeline and serving tables can refresh incrementally.
5. **Governance.** Replace persona roles with the customer's roles; run sensitive data classification and review tags; add Part 2 consent handling to `PERSONA_ENTITLEMENT`; turn on Cortex AI Guardrails.
6. **Data product.** Publish the core product to the Internal Marketplace (`sql/optional/13_internal_listing.sql`) with its contract, and version changes through `PRODUCT.CHANGELOG` (see `sql/live/15_release_v1_1.sql`).
7. **Operations.** Alerts on dynamic table failures and quality scorecard regressions; budgets per workload tag; app health on `/status`.
8. **Security review.** See [SECURITY.md](SECURITY.md).
