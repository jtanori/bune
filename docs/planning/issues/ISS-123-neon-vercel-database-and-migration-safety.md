# ISS-123: Neon/Vercel database compatibility and production migration safety

- **Issue**: ISS-123
- **Status**: Done — implemented and verified against the production Neon database
- **Epic**: `EPIC-012`
- **Priority**: P0 (Critical) — `database`, `deployment`, `security`
- **Subsystem**: `src/infrastructure/db/*`, `drizzle.config.ts`, `.github/workflows/release.yml`,
  `scripts/check-migration-safety.ts`, `scripts/doctor.sh`, `src/middleware.ts`
- **GitHub**: #50 — https://github.com/jtanori/com/issues/50
- **Depends on**: none
- **Blocks**: ISS-124, ISS-125, ISS-126, ISS-127

## Problem & audit evidence

The application is intended to run on Vercel with Neon PostgreSQL, but the current
database configuration is only safe against a local/direct PostgreSQL instance.

| Evidence                                    | Current behavior                                                                                                                            | Consequence on Neon/Vercel                                                                                                                                            |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/infrastructure/db/client.ts:15-19`     | `max: 20` in production; `globalForDb.conn` is only cached when `NODE_ENV !== "production"`                                                 | Each serverless instance can open up to 20 connections; production creates a new pool per request instead of reusing a warm instance.                                 |
| `src/infrastructure/db/client.ts:13-19`     | `postgres()` defaults to `prepare: true`                                                                                                    | Neon’s pooled endpoint is PgBouncer in transaction mode. `postgres.js` named prepared statements are not supported and fail with “prepared statement already exists”. |
| `src/infrastructure/db/migrate.ts:5-10`     | Migrations use `DATABASE_URL`                                                                                                               | If `DATABASE_URL` is the Neon pooled URL, migrations run through PgBouncer. Neon explicitly requires the direct endpoint for schema migrations.                       |
| `drizzle.config.ts:7-9`                     | Uses `DATABASE_URL`                                                                                                                         | Drizzle Kit/Studio also target the pooled URL.                                                                                                                        |
| `scripts/check-migration-safety.ts:160-170` | Uses `DATABASE_URL`                                                                                                                         | The applied-migration audit may hit the pooled endpoint.                                                                                                              |
| `.env.example:9`                            | Only documents `DATABASE_URL`                                                                                                               | There is no documented direct/unpooled URL for migrations.                                                                                                            |
| `scripts/check-env-contract.ts:57-78`       | Only checks that `DATABASE_URL` is present and non-local                                                                                    | Does not detect a pooled runtime URL without a direct migration URL, or a Neon URL missing SSL.                                                                       |
| `.github/workflows/release.yml:79-115`      | Runs migrations only against the ephemeral Docker database; the production audit receives `PROD_DATABASE_URL` but never migrates production | Production schema changes have no GitHub-driven path; a Vercel auto-deploy can race ahead of migrations.                                                              |
| `scripts/check-migration-safety.ts:82-113`  | Only flags `DROP TABLE`, `TRUNCATE`, and `DELETE FROM` without an annotation                                                                | Column drops, renames, type changes, and `SET NOT NULL` can ship without review.                                                                                      |
| No maintenance mode                         | Storefront has no controlled 503 window                                                                                                     | A breaking migration cannot be rolled out safely while old and new code overlap.                                                                                      |

Neon’s current guidance is explicit:

- The pooled hostname ends in `-pooler`; use it for application traffic.
- Use the direct connection string for migrations, `pg_dump`, and other session-level
  work.
- `postgres.js` needs `prepare: false` behind the transaction-mode pooler.
- Keep per-instance pools small (`max: 1` or `2`) on serverless platforms and initialize
  the client at module scope.

## Scope

### A. Runtime database URL and client

1. Add `src/infrastructure/db/urls.ts` with pure helpers:
   - `runtimeDatabaseUrl()`: `DATABASE_URL` → `POSTGRES_URL` → local compose default.
   - `migrationDatabaseUrl()`: `DATABASE_URL_UNPOOLED` → `DIRECT_DATABASE_URL` →
     `POSTGRES_URL_NON_POOLING` → `DATABASE_URL`.
   - `isPooledDatabaseUrl(url)`: true for a `-pooler` hostname, port `6432`, or
     `pgbouncer=true`.
   - `isNeonDatabaseUrl(url)`: hostname contains `neon.tech` (used by diagnostics only;
     behavior must not depend on the provider name).
2. `src/infrastructure/db/client.ts`:
   - Use `runtimeDatabaseUrl()`.
   - Set `prepare: false` when the URL is pooled; keep prepared statements on direct
     URLs.
   - Set `max: process.env.VERCEL ? 1 : 5`; retain the local default of 5.
   - Set `idle_timeout: 20` and `connect_timeout: 10`.
   - Cache the client globally in **all** environments, not only development.
   - Rely on Neon’s `sslmode=require`; do not disable certificate verification.
3. Do not add `@neondatabase/serverless` or any new dependency. `postgres.js` over TCP is
   supported on Vercel Fluid compute with a pooled URL and a small pool.

### B. Migration and tooling paths

1. `src/infrastructure/db/migrate.ts` uses `migrationDatabaseUrl()`.
2. `drizzle.config.ts` uses the same direct URL for `db:generate`/`db:studio`.
3. `scripts/check-migration-safety.ts` uses the direct URL and warns when the resolved
   URL is pooled.
4. `scripts/promote-owner.ts` (ISS-124) must use the direct URL. This issue establishes
   the helper it will consume.
5. `scripts/setup.sh` continues to migrate only the local Docker default; it must not
   silently migrate a remote Neon database.

### C. Migration policy: expand/contract, no destructive surprises

Adopt and enforce the following in `docs/guides/DATABASE-MIGRATIONS.md` and ADR-029:

1. **Expand first.** Add nullable columns, tables, indexes, and new code paths. Old code
   must continue to work.
2. **Dual-write during the transition.** When splitting or replacing a field, write the
   legacy and new fields until the legacy field is no longer read.
3. **Contract later.** Drop/rename/`SET NOT NULL`/type changes happen in a separate
   migration after at least one release in which the old code is gone, and after a
   backup or Neon branch exists.
4. **Never drop a field in the same migration that introduces its replacement.** The
   example: adding `first_name`/`last_name` while keeping `full_name` and dual-writing
   all three; the contract migration removes `full_name` only after the new code is
   live and verified.
5. **Phase markers.** Hand-written migrations must carry a SQL comment:
   - `-- migration-phase: expand`
   - `-- migration-phase: contract`
     Destructive or blocking operations require both a contract phase and an
     `-- allow-destructive: <reason>` annotation.
6. **Rollback is forward.** Drizzle does not generate automatic down migrations.
   Rollback is redeploying the previous code against the expanded schema; contract
   migrations are only run after the old code is gone. A Neon branch/snapshot is the
   recovery point for data loss.

Extend `scripts/check-migration-safety.ts` to detect:

- `DROP TABLE`, `TRUNCATE`, `DELETE FROM` (existing),
- `ALTER TABLE ... DROP COLUMN`,
- `ALTER TABLE ... RENAME COLUMN`,
- `ALTER TABLE ... ALTER COLUMN ... TYPE`,
- `ALTER TABLE ... ALTER COLUMN ... SET NOT NULL`,
- `DROP CONSTRAINT`.

Each requires a `-- migration-phase: contract` and `-- allow-destructive: <reason>`
annotation. Expand migrations with destructive operations fail the audit.

### D. GitHub-driven deploy and migration race

1. Production Vercel Git auto-deploy is disabled for the production branch. The release
   workflow is the sole production deploy path. Preview deployments may remain
   automatic.
2. Add a `VERCEL_DEPLOY_HOOK_URL` secret to the `production` environment and a deploy
   step after the release audit succeeds.
3. Add `workflow_dispatch` inputs to `release.yml`:
   - `run_migrations` (boolean, default `false`)
   - `maintenance_mode` (boolean, default `false`) — documents the intended window; the
     actual Vercel environment switch is manual unless a later decision adds automation.
4. When `run_migrations=true`:
   - resolve `DATABASE_URL` from `PROD_DATABASE_URL_UNPOOLED`,
   - run `npm run db:migrate`,
   - run the production-safe legal seed when it exists (ISS-125; no development users),
   - then deploy.
5. The release audit continues to run against `PROD_DATABASE_URL_UNPOOLED` so the
   applied-migration check is meaningful.
6. Do not run migrations from a Vercel build.

> **2026-12-04 update (ISS-128, owner-approved):** the deploy mechanics of this section are
> superseded — see the addendum at the end of this file. The principles remain in force:
> auto-deploy disabled, the release workflow is the sole deploy path, the audit runs against
> the unpooled URL, and migrations never run from a Vercel build.

### E. Maintenance mode

1. Add `MAINTENANCE_MODE` (default `false`) to `.env.example` and the env contract.
2. `src/middleware.ts` checks it before locale/CORS routing:
   - storefront paths return `503` with `Retry-After: 3600` and a minimal HTML page,
   - `/[locale]/admin`, `/[locale]/login`, `/api/health`, `/api/ready`, `/spec*`,
     `/_next/*`, and static assets remain reachable,
   - `/api/jobs/process` is paused with `503` so background writes do not race the
     migration,
   - the response is `noindex`.
3. Document the maintenance-window runbook in `docs/operations/OPERATIONS.md`:
   - enable the flag and redeploy the current code,
   - run the expand migration,
   - deploy the new code,
   - run smoke checks,
   - disable the flag,
   - schedule the contract migration for a later release.
4. Prefer expand/contract over maintenance mode; use the window only for a breaking
   change that cannot be made backward-compatible.

### F. Environment contract and diagnostics

1. `scripts/check-env-contract.ts`:
   - keep the existing non-local `DATABASE_URL` block,
   - warn when `DATABASE_URL` is pooled but `DATABASE_URL_UNPOOLED` is absent,
   - fail when the runtime URL is not `postgres://`/`postgresql://`,
   - warn when a Neon URL does not include `sslmode=require`.
2. `scripts/doctor.sh`:
   - accept remote/Neon URLs without failing the local-port checks,
   - print the runtime/migration URL classification (never the password),
   - verify the local Docker path still works.
3. `.env.example` documents the two URLs and the Vercel/Neon integration behavior.

## Out of scope

- Switching to `@neondatabase/serverless` or edge runtime database access.
- PostgreSQL RLS (after-production review; see ADR-032).
- Automatic down migrations or a rollback framework.
- Multi-region or read-replica routing.
- Changing the local Docker port map (5433) or the local compose stack.

## Expected behavior

- Local development with `postgres://commerce:commerce@localhost:5433/commerce` is
  unchanged.
- A Vercel deployment with Neon’s `DATABASE_URL` (pooled) and
  `DATABASE_URL_UNPOOLED` (direct) connects with `prepare: false`, `max: 1`, and a
  cached global client.
- `npm run db:migrate` uses the direct URL and succeeds.
- A destructive migration without phase/annotation fails the release audit.
- A breaking deploy can be wrapped in a 503 maintenance window without taking down the
  admin or health endpoints.

## Acceptance criteria

- [ ] **DBM-AC-01**: `isPooledDatabaseUrl()` returns true for a `-pooler` hostname, port
      `6432`, and `pgbouncer=true`; false for a direct Neon/local URL. Unit test covers
      each case.
- [ ] **DBM-AC-02**: `migrationDatabaseUrl()` prefers `DATABASE_URL_UNPOOLED`, then
      `DIRECT_DATABASE_URL`, then `POSTGRES_URL_NON_POOLING`, then `DATABASE_URL`.
      Unit test covers precedence.
- [ ] **DBM-AC-03**: On Vercel (`process.env.VERCEL` set), the runtime client uses
      `max: 1`; in local development it keeps the existing local pool size. The client is
      cached globally in production. Unit test covers the resolved options without
      opening a connection.
- [ ] **DBM-AC-04**: Pooled runtime URLs use `prepare: false`; direct URLs may keep
      prepared statements. Unit test covers both.
- [ ] **DBM-AC-05**: `migrate.ts`, `drizzle.config.ts`, and
      `scripts/check-migration-safety.ts` resolve the direct URL; a test or static
      assertion proves none of them uses the runtime URL directly.
- [ ] **DBM-AC-06**: `check-migration-safety.ts` flags `DROP COLUMN`, `RENAME COLUMN`,
      `ALTER COLUMN ... TYPE`, `ALTER COLUMN ... SET NOT NULL`, `DROP CONSTRAINT`,
      `DROP TABLE`, `TRUNCATE`, and `DELETE FROM` unless the migration carries
      `-- migration-phase: contract` and `-- allow-destructive: <reason>`. Unit fixtures
      cover pass/fail.
- [ ] **DBM-AC-07**: `MAINTENANCE_MODE=true` returns 503 for a storefront page and for
      `/api/jobs/process`, keeps `/api/health` and `/[locale]/admin` reachable (admin
      redirects to login when signed out), and adds `Retry-After` and `noindex`.
      Integration test.
- [ ] **DBM-AC-08**: `release.yml` exposes `run_migrations` and deploys through
      `VERCEL_DEPLOY_HOOK_URL` after the audit; the workflow no longer relies on Vercel
      Git auto-deploy for production. Static assertion/test or documented workflow
      review.
- [ ] **DBM-AC-09**: `npm run db:migrate` succeeds against local Docker PostgreSQL and
      the applied-migration audit reports all journal entries applied.
- [ ] **DBM-AC-10**: A Neon branch smoke test records the exact pooled runtime command
      and direct migration command with results. If Neon credentials are unavailable,
      this criterion is `BLOCKED`, not passed.
- [ ] **DBM-AC-11**: `check-env-contract.ts` warns on a pooled URL without
      `DATABASE_URL_UNPOOLED`, and `.env.example`, `INTEGRATIONS.md`, `OPERATIONS.md`,
      `README.md`, ADR-003, and ADR-029 are updated.
- [ ] **DBM-AC-12**: No new runtime dependency is added.

## Security considerations

- Never print, commit, or log a database URL with credentials. Diagnostics must mask the
  password.
- Keep `sslmode=require`; do not set `rejectUnauthorized: false`.
- Do not disable TLS to make a Neon connection work.
- A maintenance-mode page must not leak stack traces, environment values, or admin data.
- `MAINTENANCE_MODE` must not disable authentication or authorization; it only changes
  storefront availability.
- Production migration credentials must come from the GitHub `production` environment,
  never from a Vercel build variable.

## Test requirements

- Unit:
  - `tests/unit/db-urls.test.ts` — pooled/direct classification and precedence.
  - `tests/unit/db-client-options.test.ts` — resolved options for Vercel vs local.
  - `tests/unit/migration-safety.test.ts` — extended destructive/phase fixtures.
- Integration:
  - `tests/integration/maintenance-mode.test.ts` — storefront 503, health/admin
    reachable, headers.
  - Existing database integration suite against local Docker PostgreSQL.
- Operational:
  - `npm run db:migrate` against local Docker.
  - Neon branch smoke: connect with `DATABASE_URL` (pooled), run a read query, run
    `npm run db:migrate` with `DATABASE_URL_UNPOOLED`, re-run the read.
- CI:
  - `bash scripts/verify.sh`
  - `RELEASE_AUDIT_SKIP_VERIFY=1 bash scripts/release-audit.sh` with fixture env.

## Verification

```bash
# Local database path
npm run db:migrate
npm run db:seed
npx vitest run tests/unit/db-urls.test.ts tests/unit/db-client-options.test.ts \
  tests/unit/migration-safety.test.ts
npx vitest run tests/integration/maintenance-mode.test.ts

# Full gates
bash scripts/verify.sh

# Neon smoke (requires real credentials; never commit them)
# DATABASE_URL="postgresql://...-pooler.../db?sslmode=require" \
# DATABASE_URL_UNPOOLED="postgresql://.../db?sslmode=require" \
# npx tsx -e "import { sql } from './src/infrastructure/db/client'; await sql\`select 1\`"
# DATABASE_URL_UNPOOLED="postgresql://.../db?sslmode=require" npm run db:migrate
```

## Required evidence

- Unit test output with file names and pass counts.
- Integration test output for maintenance mode.
- `npm run db:migrate` output showing the journal applied.
- Neon smoke record: connection string host classification (password masked), query
  result, migration result, timestamp.
- Release workflow review note showing `run_migrations` and the deploy hook.
- CI run URL with all six gates green, or the documented exception.

## Documentation updates (ADR-030)

| File                                              | Change                                                                             |
| ------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `.env.example`                                    | `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `DIRECT_DATABASE_URL`, `MAINTENANCE_MODE` |
| `README.md`                                       | Vercel + Neon deployment and migration path                                        |
| `docs/architecture/INTEGRATIONS.md`               | Neon pooled/direct row and env names                                               |
| `docs/operations/OPERATIONS.md`                   | migration runbook, maintenance window, rollback                                    |
| `docs/adr/ADR-003-database-access-orm.md`         | update with Neon pooled/direct decision                                            |
| `docs/adr/ADR-029-database-migration-workflow.md` | expand/contract policy                                                             |
| `docs/guides/DATABASE-MIGRATIONS.md`              | new guide                                                                          |
| `scripts/doctor.sh`                               | Neon-aware diagnostics                                                             |
| `.github/workflows/release.yml`                   | migration inputs, deploy hook, direct URL                                          |

## Execution isolation (ISS-112)

Use a dedicated worktree/branch off `main`. If another agent is running, serialize
`bash scripts/verify.sh` and any dev server because Docker ports 5433/9002/1026 and
Playwright port 3000 are shared.

## Progress (2026-12-04)

Implemented:

- **§A.2**: `src/infrastructure/db/client-options.ts` sets `max: 1` on Vercel, keeps the
  local pool at 5, uses bounded timeouts, and disables prepared statements for pooled
  URLs; `client.ts` uses `runtimeDatabaseUrl()` and caches globally in every environment.
- **§B**: `src/infrastructure/db/urls.ts` helpers; `migrate.ts`, `drizzle.config.ts`, and
  `check-migration-safety.ts` resolve the direct URL; `scripts/setup.sh` refuses to migrate
  any non-local URL or alias.
- **§C**: expand/contract policy in `docs/guides/DATABASE-MIGRATIONS.md`; phase marker
  enforcement for new migrations; destructive/blocking detection for `DROP TABLE`,
  `TRUNCATE`, `DELETE FROM`, `DROP COLUMN`, `RENAME COLUMN`, `ALTER COLUMN ... TYPE`,
  `SET NOT NULL`, and `DROP CONSTRAINT`, requiring contract + `allow-destructive`.
- **§E**: `MAINTENANCE_MODE` in `.env.example` and the env contract; middleware returns
  503 for storefront and storefront APIs, pauses `/api/jobs/process`, and keeps admin,
  login, health, readiness, spec, internals, and static assets reachable; runbook added.
- **§F**: env contract rejects non-postgres schemes, warns on a pooled URL without
  `DATABASE_URL_UNPOOLED`, and warns on a Neon URL without `sslmode=require`; doctor
  classifies remote pooled/direct URLs without printing passwords.

Verification evidence (2026-12-04):

- PR #63 CI green: https://github.com/jtanori/com/actions/runs/47368880902
  (`Full System Verification` + GitGuardian).
- Local targeted: 67 unit/integration tests, `npm run typecheck`, and
  `npx tsx scripts/check-migration-safety.ts --no-db`.
- `drizzle.config.ts` module load and `bash -n` on `setup.sh`/`doctor.sh`.

Production verification (2026-12-05, release `v0.1.1`):

- Pooled `DATABASE_URL` (`-pooler`) connected and `SELECT 1` succeeded.
- Direct `DATABASE_URL_UNPOOLED` connected and `SELECT 1` succeeded.
- `npm run db:migrate` applied all 7 journaled migrations to the production Neon
  database; `drizzle.__drizzle_migrations` reported 7/7.
- Production schema: 26 public tables; `app_settings('owner_governance')` row present.
- Release smoke reported `migration-count: 7/7 applied`.
- Release run: https://github.com/jtanori/com/actions/runs/47469111497
  (deployment `dpl_34pEgNdGA5iBQPyGV28eq7zk2xN5`, backup branch
  `br-orange-field-bd22aow5`).

**DBM-AC-10 is no longer blocked.**

## Completion checklist

- [x] URL helpers and client options implemented and unit-tested
- [x] Migration paths use the direct URL
- [x] Expand/contract policy documented and enforced by the checker
- [x] Maintenance mode implemented and tested
- [x] Release workflow migration/deploy path documented and reviewed
- [x] Local Docker migration evidence captured
- [x] Neon smoke evidence captured, or AC recorded as BLOCKED
- [x] ADR-030 Doc-Touch Matrix files updated in the same commit
- [x] `bash scripts/verify.sh` green (or CI green with the documented exception)
- [x] Status moved to Done with production evidence

## Addendum — ISS-128 supersedes the §D deploy mechanics (2026-12-04, owner-approved)

ISS-128 (`docs/planning/issues/ISS-128-production-promotion-and-migration-execution.md`,
GitHub #57) supersedes the deploy mechanics of §D above. Supersession map:

| §D item                                                    | Status                                                                                                                                  |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| §D.1 disable Vercel Git auto-deploy; release workflow is the sole deploy path | **Remains** — amended ADR-021 and ISS-128 §A/§F                                                    |
| §D.1 "preview deployments may remain automatic"            | **Superseded** — ISS-128 disables preview deployments for v1; they must never receive production secrets                                |
| §D.2 `VERCEL_DEPLOY_HOOK_URL` deploy step                  | **Superseded** — exact-SHA deploys go through the Vercel API; a deploy hook is a documented fallback only (ISS-128 §F)                   |
| §D.3 `run_migrations` / `maintenance_mode` dispatch inputs | **Superseded** — the tag/release trigger replaces dispatch-driven migrations (ISS-128 §A); maintenance mode remains the manual env toggle owned by §E below |
| §D.4 migrate + legal seed on dispatch                      | **Superseded** — ISS-128 §B/§E sequencing (preflight → backup → expand-only → applied check)                                             |
| §D.5 audit against `PROD_DATABASE_URL_UNPOOLED`            | **Remains**                                                                                                                              |
| §D.6 never run migrations from a Vercel build              | **Remains**                                                                                                                              |

The implementer of this issue (#50) builds §B (URL helpers), §C (checker), and §E
(maintenance mode) as specced, and skips the §D.2–§D.4 deploy/dispatch mechanics.
