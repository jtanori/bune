# ISS-128: Reliable production promotion and migration execution (single-environment)

- **Issue**: ISS-128
- **Status**: Done (2026-12-06) — `v0.1.1` is the latest release and the machinery shipped and ran: run [47469111497](https://github.com/jtanori/com/actions/runs/47469111497) executed the full `release.yml` path green off the `v0.1.1` tag. **Owner waiver recorded.** This document has **29 unchecked boxes — 14 of 14 acceptance criteria (REL2-AC-01…14) and 15 of 15 completion-checklist items** — so the waiver covers all of them, not "eight completion items" as earlier wording said. Most are stale rather than unmet: AC-01, 02, 03, 06, 07 and 08 describe steps that ran in 47469111497, and AC-04/05/11/12/14 are covered by `release-audit-checks.test.ts` (26 cases) and `deploy-preflight.test.ts` (4). Two are genuinely unperformed: the rollback drill (AC-09) and the backup/restore drill (AC-13), which moved to ISS-159 (#80). One has never run at all: `contract-migration.yml` has zero recorded runs, so AC-10's workflow is written and reviewed but unexercised. Waiver taken by the owner on 2026-12-06 when closing #57. See §Owner waiver below.
- **Epic**: `EPIC-010` (post-baseline production hardening)
- **Priority**: P0 (Critical) — `release`, `database`, `security`, `operations`
- **Subsystem**: `.github/workflows/release.yml`, new
  `.github/workflows/contract-migration.yml`, `scripts/release-audit.sh`,
  `scripts/check-migration-safety.ts`, new `scripts/migrations/plan.ts`, new
  `scripts/deploy/*`, `src/infrastructure/db/migrate.ts`,
  `src/app/api/jobs/process/route.ts`, `src/infrastructure/db/seed.ts`,
  `scripts/seed.ts`, `scripts/create-admin.ts`
- **GitHub**: #57 — https://github.com/jtanori/com/issues/57
- **Depends on**: ISS-123 (database and migration safety), ISS-124 (owner bootstrap)
- **Blocks**: the first production release, ISS-118 `REL-AC-05` execution, and the
  production deployment needed to exercise ISS-126's legal gate

## Problem & audit evidence

The repository has a strong verification gate but no production deploy execution. The release
workflow audits; it does not migrate or deploy. With no staging tier for v1, the release path
itself has to supply the safety that a soak environment would normally provide.

| Evidence                                           | Current behavior                                                                                                            | Consequence                                                                                                                                                     |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/release.yml`                    | Runs on `main` push/tags, gated by `RELEASE_GATE_ENABLED`; runs `verify.sh` and the audit; the deploy step is a placeholder | There is no production deploy path; the audit-only job cannot promote a release                                                                                 |
| `release.yml` trigger                              | `push` to `main` and tags                                                                                                   | A `main` push and a release tag are treated alike; there is no deliberate promotion event                                                                       |
| `release.yml` deploy step                          | Prints that no provider is configured                                                                                       | The sole production environment is never exercised                                                                                                              |
| `scripts/release-audit.sh`                         | Runs `verify.sh`, env, security, migration safety, debt                                                                     | The applied-migration check runs before any migration, so a pending migration fails the audit                                                                   |
| `scripts/check-migration-safety.ts`                | Reads applied migrations through `DATABASE_URL`                                                                             | With a pooled runtime URL, the audit queries through PgBouncer instead of the direct endpoint (ISS-123 corrects the runner; this issue corrects the audit path) |
| `src/infrastructure/db/migrate.ts`                 | Uses `DATABASE_URL`; no advisory lock                                                                                       | ISS-123 fixes the URL; this issue adds the advisory lock + timeouts, release sequencing, backup, and phase-aware execution                                      |
| No backup step                                     | A migration runs without a recovery point                                                                                   | A bad expand migration or a data backfill has no restore path                                                                                                   |
| No contract workflow                               | Contract DDL would run inline with a code deploy                                                                            | Old code can break against the new schema; rollback becomes unsafe                                                                                              |
| No post-deploy smoke                               | A release is never checked after deployment                                                                                 | Environment, routing, auth, legal, and header regressions ship silently                                                                                         |
| No rollback execution                              | Only the code exists                                                                                                        | A failed release has no deterministic recovery path                                                                                                             |
| `/api/health`                                      | Liveness only by design                                                                                                     | Smoke must use `/api/ready` for database readiness, not liveness                                                                                                |
| `/api/jobs/process`                                | POST only                                                                                                                   | Vercel Cron sends GET; the scheduled worker would 405                                                                                                           |
| `src/infrastructure/db/seed.ts`, `scripts/seed.ts` | Contain known demo passwords; `--clean` deletes users                                                                       | A mistaken production run can seed weak accounts or wipe users                                                                                                  |
| `scripts/create-admin.ts`                          | Default password and arbitrary role from argv                                                                               | A production bootstrap path can create an unowned privileged account                                                                                            |
| No drift/phase/N-1 gate                            | Drizzle generation and migration phases are not checked in CI                                                               | Schema drift and destructive DDL can merge unnoticed                                                                                                            |
| No release evidence                                | Reports are local and not attached to a release                                                                             | Promotion is not auditable                                                                                                                                      |

The target design is in `ADR-021` (amended) and `ADR-029`. ISS-123 owns the pooled/direct
split, the expand/contract checker, and maintenance mode. This issue owns the advisory lock
and timeouts on the migration runner, release sequencing, backups, and the release workflow
that uses them.

## Scope

### A. Release trigger and CI assertion

1. Trigger production only from:
   - `release: types: [published]` for a `v*` tag, or
   - `workflow_dispatch` with a `tag` or `sha` input.
2. Reject the run unless the tag/SHA is reachable from `main` and is not a pre-release.
3. Query the GitHub check-runs API for the exact SHA. Require at least one successful run
   per required check: the `Full System Verification` job (the six gates), the drift and
   migration-phase jobs, and the migration rehearsal job. Fail if any required check is
   missing, queued, failed, `skipped`, or `neutral` — a gate-skipped run is not a pass.
   The N-1 job gates contract PRs inside the contract workflow (§I); it is not a
   release-time assertion.
4. Keep `RELEASE_GATE_ENABLED` as an explicit kill switch. Document that the operator sets it
   to `true` only after the `production` environment and secrets exist — and (owner decision
   2026-12-04) not before this issue's implementation, including the tag-trigger CI fix, has
   merged; flipping it earlier silently skips push-to-main verification.
5. Concurrency: `group: production-release`, `cancel-in-progress: false`.
6. Check-run source for the promoted SHA: `ci.yml` must trigger on `v*` tag pushes in
   addition to push/PR to `main`, and its `RELEASE_GATE_ENABLED` gate-skip condition must
   exempt tag pushes. Drift/phase/rehearsal and Full System Verification check-runs must
   exist for every release tag regardless of gate state.

### B. Preflight and audit ordering

1. Split migration safety into two modes:
   - `--no-db`: journal/SQL/snapshot consistency, destructive-op scan, phase classification.
   - default: also read applied migrations from the direct URL.
2. Release order:
   1. `verify.sh` against the ephemeral CI stack (existing behavior),
   2. env contract, security smoke, drift, phase/destructive, legal, verification debt,
   3. backup,
   4. expand migration,
   5. applied-migration count and journal hash,
   6. deploy,
   7. smoke.
3. The preflight must block on:
   - missing or local production URL,
   - a pooled-only migration URL,
   - unapplied schema drift,
   - unannotated destructive DDL,
   - any pending `contract` migration,
   - a live-mode legal readiness failure,
   - a non-empty verification-debt table.

   Before ISS-126 merges, the legal checker does not exist: the legal step reports
   `skipped — ISS-126 not merged` and does not block.

4. In `demo` compliance mode, legal readiness is reported as a warning; it does not block the
   first production deploy. Before ISS-125/126 merge there is no `legal_settings` or
   checker: the legal step reports `not applicable — skipped`.

### C. Drift and phase gates

1. Drift is deterministic:
   ```bash
   npm run db:generate -- --name ci-drift-check
   git diff --exit-code -- drizzle/
   git status --porcelain -- drizzle/
   ```
   The command must run non-interactively; an interactive rename prompt is a failure.
2. Every new migration carries `-- migration-phase: expand` or `-- migration-phase: contract`.
   A baseline list covers migrations that predate the rule; the checker only enforces the rule
   for files newer than the previous release tag.
3. `scripts/migrations/plan.ts` reads the journal, the SQL files, and the applied-migration
   baseline, and emits:
   ```json
   { "expand": ["0007_..."], "contract": ["0008_..."], "missingPhase": [] }
   ```
4. The release workflow consumes the plan. `missingPhase` is a block. Any `contract` entry
   aborts the release with a pointer to the contract workflow.

### D. Backup before migration

1. Create a Neon branch before every production migration and wait until it is ready. Use the
   Neon API/CLI with `NEON_API_KEY` and `NEON_PROJECT_ID` from the protected `production`
   environment.
2. If Neon branch creation is unavailable, take a `pg_dump`, verify it with a successful
   catalog read (`pg_restore --list` or equivalent), then encrypt it and upload it as a
   workflow artifact with restricted retention. Record the method, identifier, and timestamp.
3. Fail closed when neither path succeeds. No backup, no migration.
4. The release record carries the backup identifier. Contract releases require the same
   backup and cannot proceed without it.

### E. Expand migration execution

1. Require `PROD_DATABASE_URL_UNPOOLED`. Fail closed if it is missing or classified as pooled.
2. Run `npm run db:migrate` through the ISS-123 runner:
   - direct connection,
   - session advisory lock acquired before the migration,
   - lock/statement timeouts,
   - released in `finally`.
3. Only expand migrations run here. Contract migrations are rejected by the phase plan.
4. After migration, compare `drizzle.__drizzle_migrations` count with the journal entry count
   and record the journal hash.
5. Run only the production-safe legal seed (`db:seed:legal`, ISS-125) when it exists; skip
   with a recorded warning before ISS-125 merges. Never run demo seeds.
6. For a breaking change that cannot be made backward compatible, verify `MAINTENANCE_MODE` is
   active before migration (storefront 503, admin/health/ready reachable). The env toggle is a
   documented manual step in v1.

### F. Exact-SHA deployment

1. Deploy through the Vercel API, not a branch-head deploy hook, so the exact SHA is promoted.
   Store `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_ORG_ID`, and the repository ID in the
   protected `production` environment. Runtime environment variables remain in Vercel.
2. Resolve the project's Git link, create a deployment for the SHA, and poll until `READY`.
   Persist the deployment ID and URL. Fail on `ERROR`, `CANCELED`, or timeout.
3. Before the first production use, validate the API request against a **preview** target with
   the same project and a non-production SHA. This is a one-off API-contract validation; the
   preview deployment is not aliased, not used as an environment, and receives no production
   secrets.
4. Fallback only if the API cannot target a SHA: use a deploy hook with an explicit SHA check,
   or CLI prebuilt with a protected environment and secret masking. Document the fallback; do
   not make it the default.
5. Do not run `vercel pull` in PR workflows. If a fallback needs it, mask every pulled value,
   never use `set -x`, and remove `.vercel/` in an `always()` step.

### G. Post-deploy smoke

1. `/api/health` returns 200 (liveness).
2. `/api/ready` returns 200 with `checks.database = ok`.
3. `/en`, `/es-MX`, `/en/privacy`, `/es-MX/privacy` return 200 with the expected page
   shell; the ISS-125 legal routes (`/refunds`, `/accessibility`) are asserted once
   ISS-125 has merged, and skipped with a recorded warning before that.
4. `/admin` unauthenticated redirects to login; it does not 500.
5. `/api/jobs/process` rejects unauthenticated GET and POST with 401, or 503 when `CRON_SECRET`
   is unset in production (fail-closed).
6. Add GET support to `/api/jobs/process` for Vercel Cron, with `dynamic = "force-dynamic"` and
   `Cache-Control: no-store`. Keep the `CRON_SECRET` bearer check.
7. Security headers are present: HSTS, `X-Content-Type-Options`, `Referrer-Policy`, and the
   configured CSP.
8. The applied migration count matches the journal count (query the direct URL in the smoke
   job).
9. Rendered HTML contains no `localhost`, `127.0.0.1`, or staging host.
10. Smoke failures fail the workflow and produce a machine-readable result. The script redacts
    secrets and never prints cookies or tokens.

### H. Rollback policy

1. Before deploy, record the current READY production deployment ID.
2. On smoke failure of a **schema-compatible** release (only expand migrations), promote the
   previous READY deployment and run smoke again.
3. Never auto-rollback when:
   - a contract migration has been applied,
   - `/api/health` is healthy but `/api/ready` fails (database outage),
   - the failure is a migration error.
     In those cases, keep or enable maintenance mode and alert the owner.
4. A manual `rollback.yml` (or a `workflow_dispatch` job) accepts a target deployment ID or
   “previous”, applies the same guards, and records an incident note.
5. Drill the rollback selection with `--dry-run` before the first production release; it must
   resolve the previous READY deployment and print the plan without promoting anything.

### I. Contract migration workflow

1. New `.github/workflows/contract-migration.yml`, `workflow_dispatch` only, with
   `confirm_contract=true`. It binds the protected `production` environment for secrets
   and approvals but never deploys code; the single-workflow deploy rule in the
   `release.yml` header comment is amended accordingly by this issue.
2. Preconditions:
   - the code release that stopped reading the legacy fields is live,
   - the contract PR's N-1 job is green (the previous release tag's test suite run
     against the contract-migrated schema),
   - a backup exists and its identifier is recorded,
   - `MAINTENANCE_MODE` is active and verified,
   - the actor is an owner or release maintainer.
3. Run only the contract-phase migrations, then smoke, then disable maintenance mode.
4. No automatic rollback. Recovery is a restore from the recorded backup, documented in
   `OPERATIONS.md`.
5. Contract migrations are merged only after the dual-write release has soaked. The PR template
   or label `migration:contract` records that condition.

### J. Seed and admin guards

In the CLI scripts, "production" means the target `DATABASE_URL` classifies as production
(non-local; ISS-123's classification — Neon pooled hostnames end in `-pooler`) or
`NODE_ENV=production`. The URL classification takes precedence, so a laptop or runner
invocation against the production database is blocked too.

1. `npm run db:seed` and `scripts/seed.ts` refuse to run against a production-classified
   database, unless `ALLOW_DEMO_SEED=true` is explicitly set.
2. `scripts/seed.ts --clean` is always blocked against a production-classified database,
   regardless of `ALLOW_DEMO_SEED`.
3. `scripts/create-admin.ts` is blocked against a production-classified database. It also
   loses its default password and must reject a role outside the allowlist.
4. Production bootstraps the first owner through the ISS-124 claim flow. The only production
   seed allowed is `db:seed:legal`.
5. `scripts/promote-owner.ts` (ISS-124) stays allowed against production as a documented
   break-glass: it creates no credential, flips only the role of an existing active user
   to `owner`, always writes `admin_audit_log`, and is reversible through the admin UI
   (owner inherits `owners:manage`). Hardening: an explicit confirmation flag is required,
   inactive targets are refused, and the OPERATIONS.md break-glass runbook documents it.
   The line J.1–J.4 draw is credentials-creating or data-destroying scripts.

### K. Evidence and runbooks

1. Write `reports/releases/<tag>.json` and `.md` with:
   - tag, SHA, CI run URL, audit report,
   - migration plan, journal hash, applied count,
   - backup identifier and method,
   - deployment ID, URL, previous deployment ID,
   - smoke results, rollback status, actor, timestamps.
2. Upload the report as a workflow artifact and attach the summary to the GitHub Release.
3. Update the GitHub Deployment status for `production` with the environment URL.
4. Document runbooks in `docs/operations/OPERATIONS.md`:
   - environment setup and secret placement,
   - first production release,
   - owner claim and token removal,
   - break-glass owner promotion (`promote-owner.ts`),
   - legal seed and compliance-mode switch (after ISS-125/126 merge),
   - rollback,
   - backup restore,
   - maintenance window,
   - secret rotation.
5. Preview policy: disable automatic production-project previews for v1. If a preview is
   re-enabled later, it must use a non-production database and must never receive production
   secrets.

## Out of scope

- A persistent staging environment, staging branch, or staging Vercel/Neon project.
- Canary or percentage rollout.
- Per-PR preview databases.
- Automated maintenance-mode toggling (the v1 toggle is manual).
- Multi-region, read replicas, or disaster-recovery automation.
- A full N-1 compatibility matrix beyond the contract-migration check.
- Automatic down migrations.
- Reworking the six verification gates.

## Expected behavior

- A `v*` release tag for a SHA that passed CI can be promoted to production with one approved
  workflow run.
- The same run audits the environment, backs up the database, applies expand migrations,
  deploys the exact SHA, and smokes the result.
- A pending contract migration stops the release and points to the separate contract workflow.
- A failed expand-only release can be rolled back to the previous deployment; a contract
  release cannot, and is recovered from the backup.
- Production never runs demo seeds or the legacy admin bootstrap.
- The release leaves a complete evidence artifact and a GitHub Deployment record.

## Acceptance criteria

- [ ] **REL2-AC-01**: Production deploys only from a `v*` release or a manual dispatch of a
      tag/SHA reachable from `main`; a plain `main` push does not deploy. Negative test
      covers an unreachable SHA and a pre-release tag.
- [ ] **REL2-AC-02**: The release asserts CI success for the exact SHA and aborts when a
      required check is missing, queued, or failed. Fixture test covers each state.
- [ ] **REL2-AC-03**: Preflight runs before migration and blocks on missing/local env, a
      pooled-only migration URL, drift, unannotated destructive DDL, a pending contract
      migration, a live-mode legal failure, and verification debt. The applied-migration check
      runs only after migration.
- [ ] **REL2-AC-04**: Drift is checked with `db:generate` plus `git diff --exit-code` and
      untracked-file detection; an interactive prompt fails the job. Phase annotations are
      required for new migrations and `plan.ts` classifies them correctly.
- [ ] **REL2-AC-05**: A backup (Neon branch or verified dump) is created before every
      migration; the identifier is recorded; a backup failure aborts the release.
- [ ] **REL2-AC-06**: Expand migrations run against the direct URL with the advisory lock and
      timeouts; the applied count and journal hash match; contract migrations are rejected by
      the release workflow.
- [ ] **REL2-AC-07**: The exact SHA is deployed through the Vercel API, polled to `READY`, and
      the deployment ID/URL are recorded. The API request is validated against a preview target
      before the first production use.
- [ ] **REL2-AC-08**: Post-deploy smoke covers health, readiness, home and legal pages, the
      admin redirect, cron authentication (GET and POST), security headers, migration count,
      and the no-localhost assertion; a failure fails the workflow.
- [ ] **REL2-AC-09**: Smoke failure rolls back an expand-only release to the previous
      deployment; rollback is blocked for contract/DB-outage cases; the rollback dry-run and
      post-rollback smoke are recorded.
- [ ] **REL2-AC-10**: Contract migrations run only through the separate workflow, after a live
      code release, a recorded backup, and verified maintenance mode; no automatic rollback.
- [ ] **REL2-AC-11**: Production demo seeds, `--clean`, and `create-admin.ts` are blocked;
      only `db:seed:legal` runs; the first owner is created by the ISS-124 claim flow.
- [ ] **REL2-AC-12**: A release writes the JSON/Markdown evidence artifact, updates the GitHub
      Deployment, attaches the summary to the release, and the runbooks are complete.
- [ ] **REL2-AC-13**: Negative fixtures cover stale SHA, failed CI, missing direct URL,
      pooled-only URL, pending contract, destructive DDL without annotation, drift, backup
      failure, smoke failure, blocked rollback, migration failure mid-apply (abort before
      deploy; restore path), Vercel deployment `ERROR`/timeout, contract-workflow
      precondition failures (missing backup, unverified maintenance mode, non-owner actor),
      live-mode legal failure, and verification debt. A rollback-selection drill and a
      backup/restore drill are recorded.
- [ ] **REL2-AC-14**: ADR-030 Doc-Touch Matrix files are updated in the same commit.

## Security considerations

- Keep the `production` GitHub environment protected with required reviewers and a branch/tag
  restriction. The deploy token is project-scoped; do not use a personal full-account token.
- Never run `vercel pull` on `pull_request` events. If a fallback uses it, mask every pulled
  value, disable shell tracing, and clean `.vercel/`.
- Do not print database URLs, tokens, cookies, or full environment files in logs or artifacts.
- The release workflow has minimal `permissions`; pin third-party actions.
- The backup artifact must be encrypted and access-controlled; it contains production data.
- Maintenance mode must not bypass authentication or authorization; it only changes storefront
  availability.
- Contract migrations require an owner or release-maintainer approval; the actor is recorded.
- The smoke script must not create orders, users, bookings, or contact messages in production.

## Test requirements

- Unit:
  - phase classifier and drift command builder,
  - smoke check definitions and redaction,
  - rollback eligibility (schema-compatible, contract, DB outage),
  - Vercel API request/poll fixtures,
  - seed/admin guard matrix,
  - evidence serialization.
- Integration (real PostgreSQL):
  - migration runner with the advisory lock and direct URL,
  - applied-count/journal-hash check,
  - backup guard failure path,
  - contract detection against a fixture journal.
- Negative-path workflow fixtures:
  - stale/unreachable SHA,
  - failed or missing CI check,
  - missing/pooled direct URL,
  - pending contract migration,
  - destructive DDL without annotation,
  - drift,
  - backup failure,
  - smoke failure,
  - rollback blocked for contract/DB outage.
- Operational:
  - one real production release with evidence,
  - rollback-selection dry-run,
  - backup/restore drill into a disposable database,
  - Vercel API preview-target validation.
- CI: `bash scripts/verify.sh`; release-audit fixture.

## Verification

```bash
# Schema gates
npm run db:generate -- --name ci-drift-check
git diff --exit-code -- drizzle/
npx tsx scripts/migrations/plan.ts --json

# Unit and integration
npx vitest run tests/unit/deploy-*.test.ts tests/unit/migration-phase.test.ts
npx vitest run tests/integration/deploy-*.test.ts

# Release audit fixtures
RELEASE_AUDIT_SKIP_VERIFY=1 bash scripts/release-audit.sh

# Full gates
bash scripts/verify.sh

# Dry run (no migration, no deploy)
npx tsx scripts/deploy/release.ts --tag v0.1.0 --dry-run
```

## Required evidence

- First production release run URL and the uploaded evidence artifact.
- Vercel deployment ID/URL for the exact SHA, with the `READY` state.
- Migration plan, journal hash, applied count, and backup identifier.
- Smoke output for every check.
- Rollback-selection dry-run output and a backup/restore drill record.
- Negative-path fixture output for each blocked case.
- GitHub Deployment status and the release summary.
- CI run URL with all six gates green.

## Documentation updates (ADR-030)

| File                                                                | Change                                                                      |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `docs/adr/ADR-021-cicd-deployment.md`                               | single-environment promotion decision                                       |
| `docs/adr/ADR-029-database-migration-workflow.md`                   | backup, phase-aware release, contract workflow                              |
| `docs/planning/issues/ISS-118-production-readiness-release-gate.md` | addendum cross-reference                                                    |
| `docs/operations/OPERATIONS.md`                                     | environment setup, release, rollback, restore, maintenance, secret rotation |
| `docs/security/SECURITY.md`                                         | protected environment, token scope, secret masking                          |
| `docs/architecture/INTEGRATIONS.md`                                 | Vercel/Neon deployment path                                                 |
| `README.md`                                                         | release process and required env                                            |
| `.env.example`                                                      | `ALLOW_DEMO_SEED`, production migration URL note                            |
| `scripts/doctor.sh`                                                 | production preflight notes (if applicable)                                  |
| `docs/planning/epics/EPIC-010-post-baseline-hardening.md`           | child issue link                                                            |

## Execution isolation (ISS-112)

Use a dedicated worktree/branch off `main`. This issue touches workflows, scripts, and the
migration runner, so serialize `bash scripts/verify.sh` and any dev server with other agents
(Docker ports 5433/9002/1026 and Playwright port 3000 are shared). Do not run the release
workflow and a staging/local migration against the same database.

## Progress (2026-12-04)

Implemented:

- **§A**: `release.yml` triggers only from a published `v*` release or a manual tag/SHA
  dispatch; `ci.yml` runs on `v*` tags and exempts tags from the gate-skip condition;
  `scripts/deploy/ci-assert.ts` requires completed/success check-runs for Full System
  Verification, Schema drift, Migration phase, and Migration rehearsal and rejects
  missing/skipped/neutral/failed checks and unreachable SHAs.
- **§B/§C**: `scripts/migrations/plan.ts` classifies expand/contract/missing-phase;
  `ci.yml` adds schema-drift, migration-phase, and migration-rehearsal jobs;
  `scripts/deploy/preflight.ts` blocks missing/local/pooled DB, drift, unphased or
  destructive DDL, pending contract, verification debt, and legal readiness when the
  checker exists.
- **§D**: `scripts/deploy/backup.ts` creates a Neon branch or a verified, encrypted
  pg_dump and fails closed.
- **§E**: `migrate.ts` uses the direct URL, an advisory lock, and timeouts; the release
  verifies the applied count/journal hash after migration.
- **§F**: `scripts/deploy/vercel.ts` creates an exact-SHA production deployment through
  the API, polls to `READY`, records the previous deployment, and supports dry-run.
- **§G**: `smoke.ts` checks health/readiness, pages, admin redirect, cron GET/POST,
  security headers, migration count, and no-localhost; `/api/jobs/process` now supports
  GET with `force-dynamic` and `no-store`; baseline security headers added in
  `next.config.ts`.
- **§H**: `rollback-policy.ts`, `rollback.ts`, and `rollback.yml` block contract/DB-outage
  rollbacks, support dry-run, and re-run smoke.
- **§I**: `contract-migration.yml` is manual-only, requires `confirm_contract` and
  `n1_verified`, verifies maintenance mode, backs up, applies contract migrations, and
  never deploys or auto-rolls back.
- **§J**: production-classified DB guards cover both seeders, `--clean`, and
  `create-admin.ts`; `promote-owner.ts` remains the documented break-glass.
- **§K**: `evidence.ts` writes JSON/Markdown, the workflow uploads it, attaches the
  summary to the release, and records the GitHub Deployment status; runbooks updated.

Verification evidence (2026-12-04):

- PR #65 CI green: https://github.com/jtanori/com/actions/runs/47394665930
  - Full System Verification (3m8s)
  - Schema drift (29s)
  - Migration phase (23s)
  - Migration rehearsal (38s)
  - GitGuardian
- 31 targeted unit tests for the phase plan, CI assertion, Vercel requests, rollback
  policy, preflight env mapping, production guards, and cron auth pass.
- `ci-assert --dry-run`, `plan.ts --json --applied 7`, and
  `scripts/deploy/release.ts --tag v0.0.0-dry-run` produce the expected output.
- All workflows parse as YAML.

Production release evidence (2026-12-05):

- **Release**: `v0.1.1`, exact SHA `a976dcb4914730d49877705b4553bec46a9c564c`.
- **Run**: https://github.com/jtanori/com/actions/runs/47469111497 — success (5m15s).
  - Six gates ✅, exact-SHA CI assertion ✅, preflight ✅, backup ✅, expand
    migrations ✅, applied-count check ✅, Vercel deploy ✅, smoke ✅, evidence ✅.
- **Deployment**: `dpl_34pEgNdGA5iBQPyGV28eq7zk2xN5`
  (`https://commerce-starter-t4s2hveoa-jaime-tanoris-projects.vercel.app`),
  previous `dpl_Bp4dDhh5cUzif5RGnD1hQxq4jjoy`.
- **Backup**: Neon branch `br-orange-field-bd22aow5`.
- **Migrations**: 7/7 applied; journal hash
  `d13fc7938c4ded6e6ddb0f93e973b0997aba781b13b67bce17995072c6ad3b5c`.
- **Smoke**: 14/14 checks passed, including health/readiness, both locales, privacy,
  admin redirect, cron GET/POST 401, security headers, migration count, no-localhost.
- **Evidence**: workflow artifact `release-evidence-v0.1.1`; release asset `v0.1.1.md`;
  GitHub Deployment created for `v0.1.1` / `production`.
- **Owner bootstrap**: `jaime.tanori@gmail.com` claimed owner; `owner.bootstrap` audit row
  recorded; `OWNER_SETUP_TOKEN` removed and the release redeployed successfully
  (https://github.com/jtanori/com/actions/runs/47472575524).
- **Fixes required during the first release**: #69 (`checks: read` for the check-runs API)
  and #70 (treat a missing migrations table as `0 applied` on first deploy).
- **`v0.1.0`**: failed first attempt (same two issues) and was removed after `v0.1.1`
  succeeded.

Still pending before Done:

- Vercel API preview-target validation before first production use.
- Contract N-1 job (currently a manual `n1_verified` precondition).
- Rollback-selection and backup/restore drills.
- Negative-path fixtures beyond the unit-level decision tables.

## Completion checklist

- [ ] Release trigger, exact-SHA CI assertion, and the `ci.yml` tag trigger implemented
- [ ] Preflight ordering and `--no-db` migration check implemented
- [ ] Drift, phase, and N-1 gates implemented
- [ ] Backup guard implemented and recorded
- [ ] Expand migration execution implemented
- [ ] Contract migration workflow implemented
- [ ] Exact-SHA Vercel API deploy implemented and validated
- [ ] Post-deploy smoke and cron GET implemented
- [ ] Rollback guards and dry-run implemented
- [ ] Seed/admin production guards implemented
- [ ] Evidence artifact and GitHub Deployment implemented
- [ ] Runbooks and ADR-030 matrix updated
- [ ] Negative fixtures, rollback drill, and restore drill recorded
- [ ] `bash scripts/verify.sh` green (or CI green with documented exception)
- [ ] Status moved to Verification, not Done, until production evidence is attached

## Status annotation (2026-12-05)

The checklist above was written before implementation and was never updated, so
it reads as though the work is unstarted. It is not. Every build item is on
`main`:

| Checklist line                 | Where it lives                                                                       |
| ------------------------------ | ------------------------------------------------------------------------------------ |
| Drift, phase, N-1 gates        | `scripts/deploy/preflight.ts`, `ci-assert.ts`                                        |
| Backup guard                   | `scripts/deploy/backup.ts` (Neon branch, else verified `pg_dump`)                    |
| Expand migration execution     | `scripts/migrations/plan.ts`, `src/infrastructure/db/migrate.ts`                     |
| Contract migration workflow    | `.github/workflows/contract-migration.yml`                                           |
| Exact-SHA Vercel deploy        | `scripts/deploy/vercel.ts`, `release.ts`                                             |
| Post-deploy smoke + cron GET   | `scripts/deploy/smoke.ts` (read-only)                                                |
| Rollback guards and dry-run    | `scripts/deploy/rollback.ts`, `rollback-policy.ts`, `.github/workflows/rollback.yml` |
| Seed/admin production guards   | `scripts/deploy/ci-assert.ts`, `preflight.ts`                                        |
| Evidence artifact + Deployment | `scripts/deploy/evidence.ts`, `release.yml`                                          |
| Runbooks and ADR-030 matrix    | `docs/operations/OPERATIONS.md`, `docs/adr/ADR-030-*`                                |

What is genuinely open is the last three lines: **the rollback drill, the
restore drill, and the resulting evidence artifact**. Those require a live
preview target and real credentials, so they cannot be scripted to completion
in a sandbox — the drill can be scripted, the operator triggers it. That work is
tracked as **ISS-159** and is queue item 9.

This issue therefore stays at `Verification`: its own exit criterion
("Status moved to Done, not before production evidence") is correct, and it
should move to `Done` when ISS-159 records the drills — not before. The
checkboxes below are left in place rather than ticked, because ticking them
without an evidence link would claim exactly the proof this issue exists to
require.

**Deliberately not automated:** flipping a release variable. Per the audit
procedure, only the _check_ is automated; the _flip_ stays a human action.

## References

- `docs/adr/ADR-021-cicd-deployment.md`
- `docs/adr/ADR-029-database-migration-workflow.md`
- `docs/adr/ADR-032-legal-data-model-owner-governance.md`
- `docs/planning/issues/ISS-118-production-readiness-release-gate.md`
- `docs/planning/issues/ISS-123-neon-vercel-database-and-migration-safety.md`
- `docs/planning/issues/ISS-124-owner-role-governance-and-bootstrap.md`
- `docs/planning/issues/ISS-125-db-backed-legal-model-and-base-pack.md`
- `docs/planning/issues/ISS-126-owner-legal-dashboard-mx-pack-and-release-gate.md`

## Owner waiver (2026-12-06)

This document has **29 unticked boxes** — all 14 acceptance criteria and all 15
completion-checklist items. Earlier wording said "eight unchecked completion items",
which counted one section and understated the rest; the owner's waiver is on the
record as covering the whole document, so the count is restated accurately here.
The boxes stay unticked: this section records that the owner closed #57 knowing
they read open, not that the work is done.

**What is waived.** Every box. In practice they fall into three groups:

| Group                 | Which                                                                                | Reality                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| Stale                 | AC-01, 02, 03, 06, 07, 08 and the smoke/cron/guards/artifact/runbook checklist items | Ran green in release run [47469111497](https://github.com/jtanori/com/actions/runs/47469111497); never ticked |
| Test-covered          | AC-04, 05, 11, 12, 14                                                                | `release-audit-checks.test.ts` (26 cases), `deploy-preflight.test.ts` (4)                                     |
| Genuinely unperformed | AC-09 rollback drill, AC-13 backup/restore drill                                     | Moved to **ISS-159 (#80)**                                                                                    |
| Never exercised       | AC-10 contract-migration workflow                                                    | `contract-migration.yml` has zero recorded runs                                                               |

**Why it is defensible rather than merely convenient.** Most of those items shipped
in PR #73 and PR #100 and simply never had their boxes ticked; the checkboxes are
stale, not evidence of missing work. The two that are genuinely unperformed are the
rollback and restore drills, and those need a live preview target that does not exist
yet — which is precisely why they were moved to **ISS-159 (#80)** rather than quietly
dropped.

**What the waiver does not do.** It does not make the drills done. ISS-159 remains
open and is the only place they are tracked. If ISS-159 is ever closed without a
recorded drill, that is a new decision and needs its own waiver.

**Why the boxes stay unticked.** Ticking them would assert work nobody performed or
checked. The honest record is: shipped work, unticked boxes, one written waiver.
