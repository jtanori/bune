# ISS-164: Incident readiness: runbook, on-call, post-incident review

- **Issue**: ISS-164
- **Status**: Verification (2026-12-09) — runbook reviewed against a real drill,
  public status page live, post-incident template committed and used once.
  On-call is documented as a single-owner rotation; the **pager** (ISS-158
  Phase D) is still missing, so the SEV-1 "reach a human in 5 minutes" criterion
  cannot be met and is not claimed.
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P1 — `operations`
- **Subsystem**: `docs/operations/OPERATIONS.md`, new `docs/operations/incidents/`, `.github/workflows/rollback.yml`
- **GitHub**: #85 — https://github.com/jtanori/com/issues/85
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

- [x] OPERATIONS.md incident section merged (fix 06) and reviewed against a real drill.
      Drill: `reports/drills/incident-outage-2026-12-09.md`; corrections found and applied
      (status page was gated behind maintenance mode; probe timeout was 5s, now 2s).
- [x] Status page live (`/[locale]/status`) and linked from footer + error boundary.
      Built by this issue rather than borrowed from ISS-158's pinger: see ADR-044.
      Verified on a preview deployment (E2E in en + es-MX, signed-out and
      signed-in) and against a frozen database; **live production confirmation of
      the route and its links is pending the first deploy** — a preview is not
      production.
- [ ] Alert routing reaches a human within 5 minutes for SEV-1 (verified by test alert).
      **BLOCKED on ISS-158 Phase D** — there is no pager or uptime monitor, so there is
      nothing to verify. Recorded honestly in OPERATIONS.md → On-call rather than
      claimed from a passing demo.
- [x] Post-incident template committed (`docs/operations/incidents/_TEMPLATE.md`);
      one drill incident reviewed end-to-end
      (`docs/operations/incidents/2026-12-09-database-outage-drill.md`).
- [ ] Quarterly game day on the calendar with an owner.
      **OWNER ACTION** — a calendar entry cannot be created from the repository. The
      procedure and the runnable drill are in place; the recurrence is not.
      Phases 1–4 (nominal, outage, maintenance, recovery) ran against a real
      production build with a frozen database. **Phase 5, rollback, is unverified**:
      `rollback.yml` needs a release tag and a live target deployment, and the only
      tag (`v0.1.1`) has no shipped deployment to roll back to. It becomes runnable
      the first time a release ships and a second tag follows it.

## Verification level

Operational drill + documentation review

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-164 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-164 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
