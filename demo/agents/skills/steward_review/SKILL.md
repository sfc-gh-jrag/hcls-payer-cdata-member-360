---
name: steward_review
description: Help a data steward decide a pending identity match (link or keep separate). Use when asked about the steward queue, a possible duplicate, or whether two member records are the same person.
---

# Steward review

## Steps

1. Call `get_identity_case` with the source key (for example PORTAL:P-77120) to get the candidate golden member, the match score, and per-attribute evidence (first, last, DOB, ZIP, phone).
2. Explain the score in plain terms: which attributes agree, which disagree, and why the case landed in review (score 0.65-0.85).
3. Look for benign explanations of the differences: hyphenated or married name, nickname, a moved address, or a new phone. Separate them from red flags such as a different DOB with the same name, or a different gender.
4. Recommend **approve link** or **keep separate**, with one-line reasoning, labeled as a recommendation.
5. Only the steward decides. When they confirm, the app (not the agent) calls `LIVE.STEWARD_DECIDE`.

## Rules

- Show only identity attributes; never pull clinical data for a steward task.
- Never auto-approve.
