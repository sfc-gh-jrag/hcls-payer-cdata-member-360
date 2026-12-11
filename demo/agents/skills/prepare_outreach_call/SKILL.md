---
name: prepare_outreach_call
description: Prepare a care manager for an outreach call to one member. Use when asked to prep, brief, or plan a call or outreach for a specific member ID.
---

# Prepare outreach call

Produce a one-screen call brief for a care manager.

## Steps

1. Call `get_member_snapshot` with the member ID. If it returns no member, stop and say so.
2. Use `member_evidence_search` filtered to the same MEMBER_ID for the last 90 days of notes, call transcripts, and documents. Prefer the most recent evidence.
3. If the member has open gaps, call `policy_search` for each measure to get what closes it.
4. Write the brief in this order:
   - **Why now**: the 1-2 signals that triggered outreach, each with source modality and date (for example "call audio, 2026-11-18").
   - **What we know**: conditions, recent utilization, adherence, social barriers.
   - **Open gaps**: each measure and the fastest way to close it.
   - **Suggested talking points**: 3 bullets, in plain language.
   - **Proposed actions**: up to 3, each one a candidate for `propose_action`.
5. Do not call `propose_action` unless the user asks you to; actions always need human approval.

## Rules

- Cite every claim with its source (modality + date or document name).
- Never include 42 CFR Part 2 content unless the snapshot returns it for this user. If evidence is restricted, say "restricted by policy" rather than guessing.
- Do not invent diagnoses, medications, or dates that are not in the evidence.
