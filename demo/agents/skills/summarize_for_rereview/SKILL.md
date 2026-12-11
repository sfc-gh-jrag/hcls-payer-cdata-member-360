---
name: summarize_for_rereview
description: Summarize a prior authorization or appeal case for clinical re-review against medical policy. Use when asked to review, re-review, or summarize an auth, appeal, or faxed request.
---

# Summarize for re-review

Give a UM clinician a decision-ready summary of one auth or appeal.

## Steps

1. Call `get_member_snapshot` for the member.
2. Use `member_evidence_search` filtered to the MEMBER_ID with MODALITY = DOCUMENT to find the request, appeal, or faxed packet. Quote the requested service, urgency, and requesting provider.
3. Use `policy_search` for the requested service and pull the specific medical-necessity criteria.
4. Use the UM analyst tool if you need claim or auth history (as-known-at: use IS_LATEST for the current view).
5. Write:
   - **Request**: service, urgency, requester, dates.
   - **Criteria check**: a table of each policy criterion, then met / not met / unclear, then the evidence and its source.
   - **Timeline**: the relevant claims, admissions, prior auths and denials, with dates.
   - **Gaps in documentation**: what is missing to decide.
   - **Draft recommendation**: approve / deny / pend for info, labeled "draft for clinician decision".
6. Urgent requests: state the decision deadline from policy (for example 72 hours).

## Rules

- The clinician decides. Never state a final determination.
- Part 2 records are visible only to entitled roles. If the appeal involves SUD treatment, remind the user of redisclosure restrictions.
- Cite the policy document and section for every criterion.
