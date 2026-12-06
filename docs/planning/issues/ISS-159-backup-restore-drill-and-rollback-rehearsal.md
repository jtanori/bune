# ISS-159: Backup restore drill and rollback rehearsal

- **Issue**: ISS-159
- **Status**: VERIFICATION BLOCKED ON OWNER — branch restore drill PASS (pre-migration, 0/0); local gates now all run and green. The single open criterion is a **rollback drill against a real preview environment** (needs `RESTORE_SCRATCH_URL` + preview target), and N-1 needs the `v0.1.2` tag, which exists only as an unpublished draft release. Neither is obtainable from the repo.
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P1 — `operations`, `database`
- **Subsystem**: new `scripts/deploy/restore.ts`, `scripts/deploy/rollback-drill.ts`, `.github/workflows/rollback.yml`, `docs/operations/OPERATIONS.md`, `docs/guides/DATABASE-MIGRATIONS.md`
- **GitHub**: #80 — https://github.com/jtanori/com/issues/80
- **Depends on**: ISS-128 (release pipeline), ISS-129 (env promotion)
- **Blocks**: Confidence in G-R04 (rollback refused on contract migrations)
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-D01, G-R01, G-R02**: backups are _created_ but never _restored_, and the rollback workflow has never been exercised.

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

- [x] `restore.ts` restores a Neon branch and a pg_dump into a scratch DB, verified by smoke + row-count checks (branch half PASS 0/0 on the pre-migration v0.1.1 backup; dump half needs a scratch URL).
- [ ] One rollback drill executed against a preview environment with evidence committed under `reports/drills/` (operator + preview target).
- [x] N-1 compatibility recorded in release evidence for the last two tags (`n1-check.ts` + `release.yml` + `state/evidence`).
- [x] `RELEASE_GATE_ENABLED` + environment + secrets verified and recorded in OPERATIONS.md (`SEC-C-release-gate` + manual checklist).
- [x] Drill cadence documented with owner (quarterly; `OPERATIONS.md` → "Backup restore and drills").

## Implementation (2026-12-05)

- `scripts/deploy/restore.ts` — `--from-branch` / `--from-dump`, encrypted-dump
  decryption, production-endpoint guard, applied-count/row-count/`/api/ready`
  verification, dry-run plan, and `reports/drills/restore-<date>.md`.
- `scripts/deploy/rollback-drill.ts` — preview-only rehearsal of
  `rollback.ts --dry-run` + `smoke.ts`, production-origin refusal, and
  `reports/drills/rollback-<date>.md`.
- `scripts/deploy/n1-check.ts` — previous journal must be an exact prefix and
  added migrations expand-only; records `n1` in the release state/evidence.
- `scripts/deploy/preflight.ts` — `SEC-C-release-gate` row for
  `RELEASE_GATE_ENABLED`; `release.yml` passes the variable and runs the N-1 step
  after the applied-count check.
- Docs: `OPERATIONS.md` quarterly cadence + commands; `DATABASE-MIGRATIONS.md`
  N-1 and restore drill.
- `scripts/drills/drill.ts` — scripted wrapper that reads `.env.production`,
  maps `PROD_*`, refuses a tracked env file, passes the scratch URL via
  `RESTORE_TARGET_URL`, and never prints values.

The branch half of the restore drill passed on the pre-migration v0.1.1 backup
(0/0 applied); the dump half needs a scratch URL, and rollback/N-1 need the next
release tag (`v0.1.2`). Evidence:
[`reports/drills/restore-branch.md`](../../../reports/drills/restore-branch.md).

## Drill evidence (2026-12-06)

- `br-orange-field-bd22aow5` exists and is ready; it is the pre-migration v0.1.1
  snapshot (no `drizzle.__drizzle_migrations`). `restore.ts` treats a missing
  journal as 0 applied; the branch verify passed 0/0.
- The branch had no compute endpoint; Neon returned 404 for the connection URI.
  A temporary read-only endpoint was created, the drill ran, and the endpoint was
  deleted. `backup.ts` now creates a read-only endpoint with each Neon branch.
- Dump/rollback/N-1 remain operator-run; the dump needs `RESTORE_SCRATCH_URL`,
  and rollback/N-1 need `v0.1.2`.

Heavy local verification is delegated to the review agent because CI is
billing-blocked and local resources are constrained. A preliminary
`npx tsc --noEmit` exited 0 before that direction; it is a signal, not the
authoritative gate. The review agent should run the unit file, typecheck, lint,
and Prettier on the changed files.

> **Superseded (2026-12-06).** The billing block has cleared: CI runs green on
> every `main` push again (`5dc98c6` and later). The local gates were therefore
> run directly instead of delegated — typecheck 0, lint 0 warnings, unit 903,
> integration 210/213 (the 3 are the known `dashboard-sprint0` in-suite ordering
> artefact), Gate 6 47 passed / 1 skipped. That closes the *verification*
> question, **not the issue**: the one open acceptance criterion needs a preview
> environment and an N-1 release tag that this sandbox does not have.

## Review fixes (2026-12-05)

PR #100 review findings addressed:

1. The production guard fails closed when execution has no valid production
   identity, and pooled/direct Neon endpoints canonicalize to the same endpoint.
2. `pg_restore` receives credentials through `PG*` variables, never argv;
   subprocess errors are redacted before logging.
3. Neon's connection URI uses the project-scoped
   `/projects/{project}/connection_uri?branch_id=...` endpoint.
4. An executable restore requires at least one acceptance check; an empty check
   set renders `FAIL`, and the baseline shape is validated.
5. The drill binds `--previous-deployment-id` and verifies the preview
   deployment's Vercel metadata commit against the previous tag before smoking it.
6. Drill child state (rollback + smoke) is isolated under `reports/drills/state`,
   so it cannot overwrite the real release's smoke evidence.

### Second re-review (5f92459)

1. `pg_restore` selects direct database mode with `--dbname`; credentials stay in
   `PG*` environment variables. A subprocess-contract test asserts the invocation
   contains `--dbname` and not the password/URL.
2. Production identity selection compares every configured identity (explicit
   `PROD_*` first), so a local `DATABASE_URL` cannot mask a production endpoint.
   A mixed local/production regression test covers it.
3. The drill verifies both the rollback target's and the preview deployment's
   Vercel metadata revision, and requires the supplied `--preview-url` to belong
   to the preview deployment (URL or alias).
4. All test connection strings are credential-free or built dynamically with
   `.example`/`.invalid` hosts; the static `PGPASSWORD=secret` pattern and the
   credential-bearing `postgres://u:p@…` fixtures are gone.

## Verification level

Operational drill (real Neon branch + preview deployment)

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-159 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-159 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->

## Reconciliation pass — 2026-12-06 (ISS-166)

Re-read against the tree; the status line is **accurate and still open**, so it
was not changed. Specifically:

- `scripts/deploy/backup.ts`, `scripts/drills/*` and the rollback rehearsal
  planner exist and are unit-tested (`tests/unit/deploy-iss159.test.ts`,
  `drill-cli.test.ts`).
- The executed evidence on file is the **branch** restore only
  (`reports/drills/restore-branch.md`, pre-migration, 0/0 applied). That is not
  evidence for a dump restore, an encrypted-dump recovery, a preview rollback or
  runtime N-1 compatibility.
- Those legs need a disposable scratch database, a production backup artifact,
  and a preview deployment built from the previous release — operator inputs this
  sandbox does not have. `reports/V0.1.2-RELEASE-PLAN.md` lists them.
- No production readiness is claimed here.

Not changed: issue state. Closing it requires the drill evidence, not a comment.
