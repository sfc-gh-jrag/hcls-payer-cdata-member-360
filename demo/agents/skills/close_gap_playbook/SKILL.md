---
name: close_gap_playbook
description: Build a gap-closure plan for a Stars or HEDIS measure, for one member or a cohort. Use when asked how to close gaps, improve a measure, or prioritize members for a measure.
---

# Close gap playbook

## Steps

1. Use the Stars quality analyst tool to size the gap: open gaps by measure and line of business, and members with A1c over 9% when the measure is diabetes-related.
2. Use `policy_search` to get what counts as closure for the measure (for example a retinal exam claim, statin fills at 80% or more of days covered, or BP under 140/90).
3. For a single member, call `get_member_snapshot` and look for barriers in the signals (transportation, pharmacy access) that block closure.
4. Write:
   - **Measure and closure rule** (cited).
   - **Size**: members and open gaps, by line of business.
   - **Prioritized actions**: for example mail-order pharmacy, ride benefit, in-home test kit, or a PCP outreach list. Tie each action to the barrier it removes.
   - **Expected impact**: count of gaps closable this quarter, stated as an estimate.
5. Offer to `propose_action` for named members only when the user asks.

## Rules

- Cohort answers use aggregates only. Do not list member names for the Quality Analyst role; its identifiers are masked by policy.
- Label estimates as estimates.
