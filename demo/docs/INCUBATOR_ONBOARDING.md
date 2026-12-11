# Onboarding into the HCLS incubator

This folder already follows the incubator conventions (`Snowflake-Solutions/sf-hcls-solutions-incubator`), so
onboarding is a copy plus one catalog entry. Nothing here changes the incubator repo; you do that step.

## Conventions this solution follows

| Incubator rule | Here |
|---|---|
| Folder `solutions/hcls-{sub-industry}-{function}-{name}/`, sub-industry and function from the allowed lists in `scripts/generate_catalog.py` | `hcls-payer-cdata-member-360` (`payer`, `cdata`) |
| A folder holds exactly one of a plugin, an orchestrator skill or `demo/` | `demo/` (demo packaged as bounded scripts), like `hcls-cross-ops-agentic-prior-authorization` |
| Optional hand-written `OVERVIEW.md` at the solution root, linked from the generated `SOLUTION.md` | `OVERVIEW.md` |
| `SOLUTION.md` is generated, not hand-written | Not included; `generate_catalog.py` writes it |
| Demo has its own README, prerequisites, run order and teardown | `demo/README.md`, `demo/install.sh` (`doctor`, `status`, `pause`, `resume`, `reset`, `uninstall`), `demo/docs/` |
| No PHI-shaped values (the repo's `hooks/block-phi-leakage.sh`) | All data is synthetic; files pass the hook's value patterns |
| License | `demo/LICENSE` (Apache 2.0, as the incubator README states) |

## Steps

1. In a clone of the incubator, branch from `main`: `git checkout -b feature/hcls-payer-cdata-member-360`.
2. Copy this folder to `solutions/hcls-payer-cdata-member-360/` (without `.git`, `demo/.deploy-logs/` and `demo/app/node_modules/`).
3. Add the catalog entry below to `templates/solutions_catalog.yaml`, under `# ---------- Payer ----------`.
4. Regenerate and check: `python scripts/generate_catalog.py`, then `python scripts/generate_catalog.py --check`.
5. Commit the solution folder, the catalog entry and the regenerated files; open a pull request to `main`.

## Catalog entry

```yaml
  hcls-payer-cdata-member-360:
    title: Member 360 (AI-Ready Multimodal Member Data Product)
    segment: payer
    moved_from: [sfc-gh-jrag/member360-snowflake]
    summary: >-
      One governed, multimodal, time-aware member data product on Snowflake: identity
      mastering, Iceberg core and derived products, Cortex AI over calls, faxes and
      video, team agents with human-approved actions to Salesforce via MCP, and
      Part 2 and LOB governance, served by a Snowflake App Runtime app.
```

Adjust `moved_from` to wherever this repo lives before onboarding (it records provenance only).
