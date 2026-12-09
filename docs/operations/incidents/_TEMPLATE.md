# Incident review — YYYY-MM-DD — <short title>

<!--
Copy this file to docs/operations/incidents/YYYY-MM-DD-<slug>.md within 5 business
days of closing a SEV-1 or SEV-2 (OPERATIONS.md → Incident response).

Rules that make this useful rather than ceremonial:

- Blameless. The question is "why did the system allow this", never "who".
- Times are UTC and come from logs, not from memory. If you do not have the
  time, write "unknown" — an invented timestamp poisons the timeline.
- One line per event. Prose belongs in Root cause.
- Every action item gets an issue number before this file is merged. A review
  with untracked actions is a review that will not change anything.
- Link the audit finding this validates or invalidates. That is the loop that
  turns an incident into a durable fix.

Delete these comments when you fill it in.
-->

- **Severity**: SEV-1 | SEV-2
- **Status**: draft | reviewed | closed
- **Detected**: YYYY-MM-DD HH:MM UTC
- **Mitigated**: YYYY-MM-DD HH:MM UTC
- **Resolved**: YYYY-MM-DD HH:MM UTC
- **Duration (customer impact)**: Xh Ym
- **Reviewer**: <name>
- **Related**: #<issue>, #<issue>

## Summary

Two or three sentences a non-engineer can read. What broke, for whom, for how
long, and what stopped it.

## Timeline (UTC)

| Time | Event |
| --- | --- |
| HH:MM | First signal (alert, customer report, or operator noticed). |
| HH:MM | Acknowledged by <role>. |
| HH:MM | Mitigation started (which one: rollback / maintenance mode / fix). |
| HH:MM | Customer impact ended. |
| HH:MM | Root cause confirmed. |

## Customer impact

- **Surface**: checkout / storefront / admin / email / none.
- **Who was affected**: all visitors / guests only / one customer / staff only.
- **Orders or messages lost or duplicated**: <number, or "none known">.
- **Data exposure**: none / describe (if any, this is a SEV-1 regardless of duration).

## Detection

- **How was it noticed**: alert / uptime monitor / customer report / operator.
- **Time from start to detection**: Xm.
- **If a customer reported it first**, that is the finding. Say so plainly and
  link the action item that closes the gap.

## Root cause

Why the code, configuration, or process allowed this — not who typed what.

## What went well

Keep this section. A review that is only failures teaches nothing about what to
protect.

## What went badly

Especially: what made diagnosis slower than it needed to be (missing log line,
missing dashboard, no way to reproduce).

## Action items

| Action | Issue | Owner | Due |
| --- | --- | --- | --- |
| <what changes> | #<n> | <who> | YYYY-MM-DD |

## Audit cross-reference

- **Finding this validates**: G-xxx (the predicted failure happened as described) —
  or "none predicted this", which is itself a finding about the audit.
- **Finding this invalidates**: G-xxx (the audit said this was safe; it was not).
- **Findings still untested**: G-xxx.

## Did the runbook work?

- Was `OPERATIONS.md` → Incident response usable under pressure? What was
  wrong, missing, or in the wrong order?
- Did the status page reflect reality? (If it showed `operational` during the
  incident, that is a bug in the probe, not a comms problem.)
- Did rollback-vs-fix take the decision the review would take again?
