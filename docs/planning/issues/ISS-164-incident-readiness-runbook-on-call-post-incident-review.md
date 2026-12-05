# ISS-164: Incident readiness: runbook, on-call, post-incident review

- **Issue**: ISS-164
- **Status**: Ready (planning complete; implementation not started)
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P1 — `operations`
- **Subsystem**: `docs/operations/OPERATIONS.md`, new `docs/operations/incidents/`, `.github/workflows/rollback.yml`
- **GitHub**: — (not yet created; run `gh issue create` then add the number here)
- **Depends on**: ISS-158 (alerting), ISS-159 (drills)
- **Blocks**: none; partially scripted by fix 06
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-I01, G-I02**: `OPERATIONS.md` (323 lines) covers local dev, DB, jobs, release, backups — and nothing about operating during an incident. `grep -i incident|on-call|status page` returns nothing. There is no severity model, no escalation path, no status page, no on-call rota, and no post-incident review template. Combined with G-O03 (no alerting), incidents are currently discovered by customers.

## Scope

- Incident section in `OPERATIONS.md` (severity table, first-30-minutes checklist, rollback-vs-fix decision tree, comms template) — delivered by **fix 06**.
- Status page: hosted page fed by the `/api/ready` pinger (ISS-158); link it from the site footer and the error boundary.
- On-call: single-owner primary rotation documented; alert routing (email → phone) recorded; revisit at the second operator.
- Post-incident review: `docs/operations/incidents/_TEMPLATE.md` + one file per SEV-1/SEV-2 within 5 business days; each review must link the audit finding it validates or invalidates.
- Game day (quarterly, with ISS-159): simulate DB outage → maintenance mode → rollback → post-incident doc.

## Acceptance criteria

- [ ] OPERATIONS.md incident section merged (fix 06) and reviewed against a real drill.
- [ ] Status page live and linked from footer + error boundary.
- [ ] Alert routing reaches a human within 5 minutes for SEV-1 (verified by test alert).
- [ ] Post-incident template committed; one drill incident reviewed end-to-end.
- [ ] Quarterly game day on the calendar with an owner.

## Verification level

Operational drill + documentation review

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-164 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-164 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
