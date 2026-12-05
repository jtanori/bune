# ISS-159: Backup restore drill and rollback rehearsal

- **Issue**: ISS-159
- **Status**: Ready (planning complete; implementation not started)
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P1 — `operations`, `database`
- **Subsystem**: new `scripts/deploy/restore.ts`, `scripts/deploy/rollback-drill.ts`, `.github/workflows/rollback.yml`, `docs/operations/OPERATIONS.md`, `docs/guides/DATABASE-MIGRATIONS.md`
- **GitHub**: — (not yet created; run `gh issue create` then add the number here)
- **Depends on**: ISS-128 (release pipeline), ISS-129 (env promotion)
- **Blocks**: Confidence in G-R04 (rollback refused on contract migrations)
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-D01, G-R01, G-R02**: backups are *created* but never *restored*, and the rollback workflow has never been exercised.

- `scripts/deploy/backup.ts` prefers a Neon branch and falls back to an encrypted `pg_dump`, but there is no restore entry point: `ls scripts/deploy/` shows backup/rollback but no restore.
- `ISS-128` status is "drills/N-1 pending".
- `release.yml` and `rollback.yml` both no-op unless the `RELEASE_GATE_ENABLED` repository variable is `true`; that could not be verified from this environment (GitHub API returned 403 for repository variables).

An untested backup is a hope, not a backup.

## Scope

### Restore tooling
- `scripts/deploy/restore.ts`: two modes — `--from-branch <neon-branch>` (promote/attach) and `--from-dump <path>` (decrypt + `pg_restore` into a scratch database). Refuses to run against the production database name unless `--force`.
- Post-restore verification: applied migration count matches, row counts for `orders/bookings/users` within tolerance of the pre-restore snapshot, `/api/ready` green against the restored DB.

### Drills
- `scripts/deploy/rollback-drill.ts`: deploy current tag to a preview target → tag previous → run `rollback.yml` logic → `smoke.ts` → record `reports/drills/rollback-<date>.md`.
- Quarterly schedule (documented, calendar reminder until automated): restore drill + rollback drill.
- N-1 check: verify the previous release's migrations still apply cleanly to a database at the current schema (expand-only), and record the result in the release evidence.

### Release-gate configuration check
- Add a preflight row `SEC-C-release-gate`: verify `RELEASE_GATE_ENABLED`, the `production` environment, and required secrets exist (GraphQL/API where allowed; otherwise a documented manual checklist step in `OPERATIONS.md` "First production release checklist").

## Acceptance criteria

- [ ] `restore.ts` restores a Neon branch and a pg_dump into a scratch DB, verified by smoke + row-count checks.
- [ ] One rollback drill executed against a preview environment with evidence committed under `reports/drills/`.
- [ ] N-1 compatibility recorded in release evidence for the last two tags.
- [ ] `RELEASE_GATE_ENABLED` + environment + secrets verified and recorded in OPERATIONS.md.
- [ ] Drill cadence documented with owner.

## Verification level

Operational drill (real Neon branch + preview deployment)

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-159 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-159 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
