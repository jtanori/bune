# Operations Runbook

## Local services (docker-compose.yml)

| Service             | Host port   | Notes                                            |
| ------------------- | ----------- | ------------------------------------------------ |
| PostgreSQL 16       | 5434        | db `commerce_bune`, user/password `commerce`          |
| MinIO API / Console | 9002 / 9003 | credentials `commerce` / `commerce-dev`          |
| Mailpit SMTP / UI   | 1026 / 8026 | captures all local mail; HTTP API `/api/v1/send` |

Ports are remapped deliberately; update compose, `.env.example`, `.env.local` and `scripts/doctor.sh` together.

## Database

- Schema source of truth: `src/infrastructure/db/schema.ts` (ADR-029).
- Runtime traffic uses the pooled `DATABASE_URL` (`-pooler`); migrations, Drizzle Kit,
  and administrative scripts use the direct `DATABASE_URL_UNPOOLED`
  (`DIRECT_DATABASE_URL` / `POSTGRES_URL_NON_POOLING` are accepted aliases).
- Migrations are journaled under `drizzle/` and applied exactly once.
- Commands: `npm run db:generate` (from schema), `npm run db:migrate` (applies journal),
  `npm run db:studio`.
- Full policy and runbooks: `docs/guides/DATABASE-MIGRATIONS.md`.

### Maintenance mode (ISS-123)

`MAINTENANCE_MODE=true` returns 503 for storefront pages, `/api/v1/*`, and
`/api/jobs/process`. Admin, login, `/api/health`, `/api/ready`, `/spec*`, and static
assets stay reachable. The flag never bypasses authentication.

Window: enable + redeploy current code → backup → expand migration → deploy new code →
smoke → disable + redeploy. Contract migrations run in a later release. On Vercel, an env
change requires a redeploy.

### Owner bootstrap and governance (ISS-124)

- Roles: `customer`, `collaborator`, `admin`, `owner`. `owner` has every admin capability
  plus `legal:manage` and `owners:manage`.
- Only an owner can assign/revoke owner or modify an owner row. The last active owner cannot
  be demoted. Every role change writes `admin_audit_log`.
- Mutations lock `app_settings('owner_governance')` with `FOR UPDATE` and re-check the owner
  count, so concurrent demotions cannot reach zero owners.

**Primary path (Vercel, no terminal):**

1. Set `OWNER_SETUP_TOKEN` (32+ random bytes) and optionally `OWNER_SETUP_EMAIL`; redeploy.
2. Register or sign in with the intended owner account.
3. Visit `/[locale]/owner-setup`, submit the token, and confirm the promotion.
4. Remove `OWNER_SETUP_TOKEN` and redeploy. The route returns 404 once an owner exists.

**CLI fallback (direct database access):**

```bash
npx tsx scripts/promote-owner.ts owner@example.com --confirm
npx tsx scripts/promote-owner.ts owner@example.com --demote --confirm
```

The CLI uses `migrationDatabaseUrl()` and refuses to demote the last active owner.

**Break-glass SQL (Neon SQL editor):**

```sql
BEGIN;
INSERT INTO app_settings (key, value)
VALUES ('owner_governance', '{}'::jsonb)
ON CONFLICT (key) DO NOTHING;
SELECT 1 FROM app_settings WHERE key = 'owner_governance' FOR UPDATE;

-- Abort if this returns > 0.
SELECT count(*) FROM users WHERE role = 'owner' AND is_active = true;

WITH before AS (
  SELECT id, role FROM users WHERE email = 'owner@example.com' FOR UPDATE
), updated AS (
  UPDATE users SET role = 'owner', updated_at = now()
  WHERE id = (SELECT id FROM before)
  RETURNING id
)
INSERT INTO admin_audit_log (actor_user_id, action, entity_type, entity_id, before, after)
SELECT before.id, 'owner.break_glass', 'user', before.id::text,
       jsonb_build_object('role', before.role), '{"role":"owner"}'::jsonb
FROM before;

COMMIT;
```

### Two seeders (different fixtures)

```bash
npm run db:seed            # integration fixtures: admin@commerce.local, owner@commerce.local,
                           # customer@commerce.local, classic-hoodie
npx tsx scripts/seed.ts    # storefront/E2E fixtures: admin@example.com, owner@example.com,
                           # customer/collaborator, booking + digital products
```

CI runs both. `scripts/seed.ts --clean` truncates domain data first (destructive; dev only).

## Background jobs

`POST /api/jobs/process` (auth: `Bearer $CRON_SECRET`, production fails closed when unset) does:

1. cancel `pending` bookings older than 15 minutes,
2. send 24h/1h booking reminders (idempotent stamps),
3. drain registered worker queues (currently `deliverables`).

Schedule externally (Vercel cron or an external pinger every 1-5 min); see `docs/guides/BACKGROUND-JOBS.md`.
A 5-minute cadence releases slots within ~20 minutes instead of 15.

## Storefront rendering and cache boundary (ISS-190 / #176)

The three browsing routes — `/[locale]`, `/[locale]/catalog`, `/[locale]/products/[slug]` — are
**request-time dynamic** and say so explicitly (`export const dynamic = "force-dynamic"`). Measured
on the production build: all three appear as `ƒ` in the build route table and return
`Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate` with no `x-nextjs-cache`
header. The cause is structural, not a setting — the localized shell reads cookies (theme, session)
and the catalog/PDP read request headers (`searchParams`, CSP nonce).

Consequences for operators:

- **`revalidate` would be inert** on these routes. Do not "fix" a stale storefront by adding a
  timer; there is no cached rendering for a timer to refresh. A newly created product appears on
  home, catalog page 1 and its PDP on the next request with no redeploy (covered by
  `tests/e2e/product-visibility-no-redeploy.spec.ts`).
- **No ISR, no `revalidateTag`, no CDN caching for browsing pages yet.** CDN headers, `revalidateTag`
  and any cacheable-shell split are ISS-162 / #83's scope and need an ADR; ISS-190 deliberately did
  not add a second caching mechanism.
- **Do not cache these routes at the edge ad hoc** (e.g. a CDN rule or a reverse-proxy cache).
  A shared cache in front of a cookie-reading page can serve one visitor's theme/session shell to
  another. The storefront shell must be decoupled before any cache-control change.

Performance for browsing is a query property: catalog pages are a constant two statements plus the
category list, and the 10k-product benchmark in `scripts/bench/storefront-catalog.ts` records the
current envelope (`reports/iss-190/benchmark-10k.json`).

## Verification

`bash scripts/verify.sh` runs 6 gates: typecheck, lint, unit, integration (live Postgres/MinIO/Mailpit),
production build, Playwright E2E. Reports go to `reports/verify-*.md` and `reports/latest.md`.
Playwright needs `npx playwright install --with-deps chromium` once per machine/CI runner.

## Headless API and spec (ISS-119 / ADR-031)

Two deployment modes share one codebase:

| Mode                          | Configuration                   | Behavior                                                                |
| ----------------------------- | ------------------------------- | ----------------------------------------------------------------------- |
| Built-in storefront + API     | defaults                        | Storefront pages render; `/api/v1/*` and `/spec*` are available.        |
| API-only (`api.mydomain.com`) | `HEADLESS_STOREFRONT_ONLY=true` | Public storefront pages return 404; admin, login, API, and spec remain. |

Headless environment variables:

| Variable                          | Default                 | Notes                                                                                                         |
| --------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| `CORS_ALLOWED_ORIGINS`            | empty                   | Exact browser-origin allowlist for `/api/v1` and `/spec`; empty emits no browser CORS headers. Never use `*`. |
| `COOKIE_DOMAIN`                   | unset                   | Optional shared cookie domain for multi-subdomain deployments.                                                |
| `HEADLESS_STOREFRONT_ONLY`        | `false`                 | `true` enables API-only mode.                                                                                 |
| `SPEC_PUBLIC_ENABLED`             | `true`                  | **Recommended `false` in production** to require an admin Bearer token for `/spec*`.                          |
| `NEXT_PUBLIC_APP_URL` / `APP_URL` | `http://localhost:3000` | Base URL for the OpenAPI server entry and payment redirects.                                                  |

Post-deploy smoke checks:

```bash
curl -s "$NEXT_PUBLIC_APP_URL/spec" | head -c 200          # openapi: 3.1.0
curl -s "$NEXT_PUBLIC_APP_URL/spec/agent" | head -n 5      # Markdown builder pack
curl -si -X OPTIONS "$NEXT_PUBLIC_APP_URL/api/v1/cart" \
  -H "Origin: https://shop.example.com" \
  -H "Access-Control-Request-Method: POST" | head -n 20    # 204 + CORS headers
```

Use `Authorization: Bearer <token>` for clients; `X-Cart-Id` replaces third-party cookies. Full
recipes: `docs/guides/HEADLESS-API.md`.

## Deployment setup (ISS-129)

Use [`docs/operations/DEPLOYMENT.md`](DEPLOYMENT.md) for the Neon/Vercel/GitHub
setup. The short version is one local file and one manifest:

```bash
cp .env.production.example .env.production
npm run env:check    -- --file .env.production
npm run env:push:all -- --file .env.production          # dry-run
npm run env:push:all -- --file .env.production --apply  # write
```

`scripts/deploy/env-manifest.ts` is the only key mapping; `scripts/deploy/push-env.ts`
validates required/dev values before any write, refuses a tracked env file, and
never prints a value. `OWNER_SETUP_TOKEN` is temporary and needs `--include-temp`.

## Production release gate (ISS-118)

`scripts/release-audit.sh` is the release gate distinct from the PR test gate. It runs the six
`verify.sh` gates (including the themed Gate 6b) plus five audit checks and writes
`reports/release-audit.md`.

```bash
# Full local audit (runs verify.sh first)
bash scripts/release-audit.sh

# Audit-only (the release workflow runs verify.sh in an earlier step of the same job)
RELEASE_AUDIT_SKIP_VERIFY=1 bash scripts/release-audit.sh
```

**Unreachable production database (review finding F8):** the `migration-applied`
check resolves `DATABASE_URL_UNPOOLED` (falling back to `DATABASE_URL`) and connects
directly, so it fails if the production database is not reachable from the runner
(private VPC, firewall). It also warns when the resolved URL is pooled. In that case
the migration-count exemption remains available when that count is verified
through your normal deploy channel:

```bash
RELEASE_AUDIT_SKIP_VERIFY=1 RELEASE_AUDIT_SKIP_DB_CHECK=1 bash scripts/release-audit.sh
```

`RELEASE_AUDIT_SKIP_DB_CHECK=1` passes `--no-db` to `check-migration-safety.ts`,
which reports `migration-applied` as `skip` (block-severity checks only fail the
audit on `fail`). Journal/file/snapshot consistency and destructive-op scanning
still run. Do not leave this exemption enabled permanently. This is **not** a
legal-readiness exemption: ISS-126 still requires a reachable explicit direct
legal DB and fails closed without one. A skipped migration count cannot clear
that BLOCK; use an approved direct connection rather than bypassing legal reads.

### Severity matrix

**BLOCK** (any failure exits 1):

| Variable                                    | Rule                                                                                                   |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Database URLs                               | Both explicit; distinct usernames, direct migration endpoint, `sslmode=verify-full&sslrootcert=system` |
| `NEXT_PUBLIC_APP_URL` / `APP_URL`           | present; `https://`; not localhost                                                                     |
| `STRIPE_WEBHOOK_SECRET`                     | required when `STRIPE_SECRET_KEY` is set; no dev/CI default                                            |
| `CONEKTA_WEBHOOK_SECRET`                    | required when `CONEKTA_PRIVATE_KEY` is set; legacy `CONEKTA_SECRET_KEY` accepted; no dev default       |
| `CRON_SECRET`                               | present (fail-closed worker)                                                                           |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | present; not `commerce`/`commerce-dev`                                                                 |
| `SMTP_HOST`                                 | present; not localhost                                                                                 |

**WARN** (collected, non-fatal):

| Check                                                 | Behavior                                     |
| ----------------------------------------------------- | -------------------------------------------- |
| `LLM_API_KEY` absent                                  | AI deliverables fall back to deterministic   |
| `LLM_API_KEY` set without `LLM_MODEL`/`LLM_BASE_URL`  | half-configured warning                      |
| `SENTRY_DSN` / `ANALYTICS_ID` absent                  | optional monitoring warning                  |
| `S3_ENDPOINT` localhost                               | production storage endpoint warning          |
| `CRON_SECRET` shorter than 16 chars                   | weak-secret warning                          |
| `MAINTENANCE_MODE` invalid                            | must be `true` or `false`                    |
| `DATABASE_URL` pooled without `DATABASE_URL_UNPOOLED` | migrations/admin scripts will use the pooler |

Other audit checks: log-hygiene/OPENAI-boundary/committed-credentials/localhost-config
(`check-security-smoke.ts`), journal/file/snapshot consistency + applied migrations + destructive-op
allowlist (`check-migration-safety.ts`), an empty `VERIFICATION-DEBT.md`
(`check-verification-debt.ts`), and actual legal state in both locales
(`check-legal-compliance.ts`, see the ISS-126 section below).

### Release workflow (`.github/workflows/release.yml`)

- It is the **only** workflow permitted to deploy code; the contract and rollback workflows
  may bind the same protected `production` environment for secrets and approvals, but they
  never deploy.
- The six verification gates run against ephemeral Docker services. Production
  preflight then receives `PROD_*` values and checks the env contract, migration
  plan/drift, verification debt and actual legal readiness. The standalone audit
  above is read-only; the ISS-128 release pipeline below deliberately performs
  backup, expand migrations and insert-only legal seeding before deploying.
- Only after the protected environment, all secrets and first-release checklist
  are ready **and the owner authorizes enablement**, set the repository variable:

  ```bash
  gh variable set RELEASE_GATE_ENABLED --body true
  ```

- Required environment secrets: `PROD_DATABASE_URL`, `PROD_NEXT_PUBLIC_APP_URL`, `PROD_APP_URL`,
  `PROD_STRIPE_SECRET_KEY`, `PROD_STRIPE_WEBHOOK_SECRET`, `PROD_CONEKTA_PRIVATE_KEY`,
  `PROD_CONEKTA_WEBHOOK_SECRET`, `PROD_CRON_SECRET`, `PROD_S3_ENDPOINT`,
  `PROD_S3_ACCESS_KEY_ID`, `PROD_S3_SECRET_ACCESS_KEY`, `PROD_S3_BUCKET_NAME`, `PROD_SMTP_HOST`,
  `PROD_SMTP_PORT`, and optionally `PROD_LLM_API_KEY`, `PROD_LLM_MODEL`, `PROD_LLM_BASE_URL`,
  `PROD_SENTRY_DSN`, `PROD_ANALYTICS_ID`.
- The standalone audit writes `reports/release-audit.md`. The production workflow
  uploads `reports/releases/` as `release-evidence-<tag>`, including preflight and
  the post-migration `legal-compliance.md`. Do not confuse a fixture audit with
  a production deployment or a release authorization.

## Production release pipeline (ISS-128)

Production deploys only from a published `v*` GitHub Release or a manual dispatch of a
tag/SHA reachable from `main`. A plain push to `main` does not deploy. The release
workflow is the sole production deploy path.

| Stage                        | Command                                                                                  | Evidence                                                         |
| ---------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Exact-SHA CI                 | `npx tsx scripts/deploy/ci-assert.ts`                                                    | `ci.json`                                                        |
| Preflight                    | `npx tsx scripts/deploy/preflight.ts`                                                    | `preflight.json`                                                 |
| Backup                       | `npx tsx scripts/deploy/backup.ts`                                                       | `state.json` backup id                                           |
| Expand migration             | `npm run db:migrate`                                                                     | applied count + journal hash                                     |
| Legal seed + readiness       | `npm run db:seed:legal` then `npx tsx scripts/check-legal-compliance.ts`                 | `legal-compliance.md` (also checked in preflight)                |
| Exact-SHA deploy + promotion | `npx tsx scripts/deploy/vercel.ts`                                                       | deployment ID/SHA, previous target, verified aliases/hosts       |
| Smoke                        | `npx tsx scripts/deploy/smoke.ts` with deployment ID/SHA, verified aliases, and base URL | `smoke.json` with tested deployment/SHA and final response hosts |
| Evidence                     | `npx tsx scripts/deploy/evidence.ts`                                                     | `reports/releases/<tag>.json/.md`                                |

Release order is fixed: six gates → exact-SHA CI assertion → preflight → backup →
expand migration → insert-only legal seed → applied-count check → legal compliance
check → exact-SHA Vercel deploy → verified production-target promotion/aliases → smoke → evidence. The
applied-migration check never runs before the migration.

Release and rollback smoke require `--deployment-id`, `--tested-sha`, `--allowed-hosts`, and Vercel read credentials so the exact target is checked before and after probes. Maintenance-mode contract smoke remains separate because it does not promote a deployment. The rollback drill's `--preview` mode is deliberately separate and makes no production-target claim.

The Vercel deploy step selects a rollback target that owns every configured
production hostname: the active target if it owns them, otherwise the newest READY
production deployment whose aliases own them. If no such deployment exists, the release
stops before creating a candidate; it never uses an unaliased active target as the
rollback. It validates the candidate project/SHA/production target and READY state,
sends at most one promotion request unless the candidate and all aliases are already
verified, then polls the project production target and aliases for every configured
public hostname. A timed-out or lost promotion response is reconciled through reads only;
release smoke is not run unless the candidate and aliases are verified. If deployment
creation returns an unknown outcome, do not rerun/dispatch the release until the
operator reconciles Vercel deployments for that tag/SHA; the local state guard cannot
act as a cross-run lock. Drift observed by a read is treated as concurrent change
and not overwritten. Vercel does not provide a compare-and-swap precondition for the
promotion request, so a dashboard or other writer can still race after that read; the
workflow cannot prevent or undo that stale write. Serialize all production writers
operationally and reconcile the active target after any ambiguous result.

Before backup or migration, the release preflight asserts
`autoAssignCustomDomains=true` and `gitProviderOptions.createDeployments="disabled"`.
The first is required so an explicit promotion or rollback moves the configured custom
hosts; the second is the actual anti-bypass control for Git pushes. Both values are
recorded in release evidence. Do not use `autoAssignCustomDomains=false` as the
anti-bypass lever. If `autoAssignCustomDomains` is disabled, promotion moves the target
pointer but not the custom domains, and the release must fail before mutating.

The release also runs `deploy:bucket-cors:check` before deploying the catalog-import UI:
the bucket must allow `POST` only from the configured production origins, with `*` form
headers and `ETag` exposed. Apply or repair it with
`npm run deploy:bucket-cors:apply -- --env-file .env.production`; `docker/minio/cors.json`
is an illustrative reference, not the production source of truth.

The localhost smoke guard matches URL forms (`http(s)://localhost`, `//localhost`,
`localhost:port`, `127.0.0.1` with scheme/port), not the bare word in operator prose.

Rollback follows the same fail-closed rule: it verifies that the current target still
matches the release's candidate, the rollback deployment is READY and belongs to the
project, and the target/aliases match before rollback smoke. Before sending the rollback
mutation, it requires the target to own every configured host or `autoAssignCustomDomains=true`;
otherwise it fails without mutation. A failed post-mutation verification is recorded as
`rollback-unverified` and quarantined for manual reconciliation. The manual rollback
workflow downloads the exact tag's release-evidence artifact to recover that state;
if the artifact is missing or expired, it refuses to proceed. Artifact selection is
bound to the exact release tag/SHA and the current Vercel production target; legacy
or promotion-unverified snapshots require an explicit target and live target
reconciliation. The CLI cannot make Vercel's read-then-promote sequence atomic, so
operators must prevent out-of-band Vercel target or alias changes during releases and
rollbacks. For this solo team, schedule each release or rollback as a single-operator
production change window: do not promote from the Vercel dashboard or another workflow
while it is in progress. Afterward, reconcile the live target and aliases before ending
the window. Ambiguous rollback outcomes are not retried; the delivery freeze remains
until an operator reconciles the live target and evidence. Smoke records the expected deployment ID/SHA, rechecks the exact SHA and active target/aliases immediately before and after its probes, and checks each final response host after redirects against the verified aliases, in addition to its existing health and route checks.

`ci-assert.ts` requires completed/success check-runs for the exact promoted SHA
(Full System Verification, Schema drift, Migration phase, Migration rehearsal).
The verification job therefore runs on every push to `main` as well as tags and
pull requests; `release.yml` has no `push` trigger, so there is no duplicate.
A manual dispatch of a SHA whose verification never ran fails as `missing`, and
a tag release dispatched before that tag's CI finishes fails with the pending
state — wait for the tag run rather than bypassing the assertion.

**Required GitHub `production` environment secrets:** `PROD_DATABASE_URL` is the
protected audit copy of the restricted runtime URL; `PROD_DATABASE_URL_UNPOOLED`
is the separately privileged direct migration URL. Existing installations that
stored the direct URL under both names must deliberately update the protected
`PROD_DATABASE_URL` copy after reviewing access and rotation procedures; the push
tool skips existing values unless explicitly forced. Static release checks require
separate usernames and verified-TLS URL settings; actual Vercel configuration,
certificate validation and privileges require independent hosted verification.

`PROD_*` audit/runtime values,
`PROD_DATABASE_URL_UNPOOLED`, `VERCEL_TOKEN`, `VERCEL_PROJECT_ID`, `VERCEL_ORG_ID`,
`NEON_API_KEY`, `NEON_PROJECT_ID`, and `BACKUP_PASSPHRASE` (dump fallback only). Runtime
values live in Vercel; the GitHub copies are for the audit and migration steps. Use the
[deployment setup guide](DEPLOYMENT.md) and `npm run env:push:all` so the two stores do not
drift.

**Required Vercel runtime variables:** pooled `DATABASE_URL`, `APP_URL`,
`NEXT_PUBLIC_APP_URL`, `CRON_SECRET`, S3/SMTP/payment provider values, and
`OWNER_SETUP_TOKEN` only until the first owner claims. Never put production secrets in
Preview scope.

### Contract migrations (protected, ordered)

Contract migrations are applied only through `.github/workflows/contract-migration.yml`.
For the booking 0021 cutover, prefer the single launcher below rather than manually
starting two workflows:

```bash
npm run deploy:booking-0021-cutover -- \
  --tag v0.2.0 --previous-tag v0.1.9 --base-url https://shop.example.com
# Dry-run prints the proposed sequence. Add --execute only to dispatch it:
npm run deploy:booking-0021-cutover -- \
  --tag v0.2.0 --previous-tag v0.1.9 --base-url https://shop.example.com --execute
```

The launcher refuses concurrent release/cutover runs, dispatches the application-first
release on `main`, and waits for the protected release and contract jobs in order. The
release preflight allows this mode only when an existing database has
`0021_booking_valid_time_range` as its **sole** pending journal entry. Main also contains
`0021_product_variant_sku_lower_unique` (expand) at journal index 21; booking retains its
contract tag at journal index 22. First complete an ordinary product-only release that applies
the SKU expand migration, then pass that successful release tag as `--previous-tag`. The
booking release must include both journal entries and see only booking 0021 pending. If the
SKU migration or any other migration is still pending, the app-first preflight blocks; do not
use contract catch-up to bypass this order.

That release backs up, skips migrations, deploys the exact tag, and must pass the app-first
smoke before the contract job can start. App-first smoke is the only deferred-contract mode:
it requires `0021_booking_valid_time_range` to be the sole pending migration and expects the
applied count one behind the tag journal (for example `22/23 applied`). Normal smoke and
contract-mode smoke remain strictly fully applied. A fresh database or already-applied
booking 0021 also blocks the app-first path. Ordinary releases still fail closed on pending
contracts; `npm run db:migrate` retains its contract guard.

The contract job requires a second protected-environment approval. Before approving it,
set `MAINTENANCE_MODE=true`, redeploy, and verify the workflow's maintenance check; it checks
again immediately before migration. It backs up, runs `n1-check.ts --contract`, applies the
migration, verifies the applied journal and both named 0021 constraints, then runs contract
smoke checks. The launcher waits for the combined workflow to finish. After success, set
`MAINTENANCE_MODE=false`, redeploy, and press Enter in the launcher; it verifies storefront
and readiness both return HTTP 200. The launcher never edits Vercel settings or applies a
migration itself. If any protected job fails, it stops and reports the run rather than
advancing to a later stage.

For other contract migrations, the existing manual workflow inputs remain available:
`tag`, `previous_tag`, `confirm_contract=true` and `n1_verified=true`, after compatible code
is live, a backup exists, and maintenance mode is active and verified. The workflow never
deploys code in manual mode and never auto-rolls back. Recovery is a restore from the
recorded backup.

`npm run db:migrate` refuses pending contract migrations on non-local targets
unless `ALLOW_CONTRACT_MIGRATIONS=true`. The contract workflow sets that only
after its approval, maintenance, backup and N-1 gates; disposable local
databases are exempt so rehearsals can still apply the full journal.

A database that missed several releases can have a contract in the middle of the
pending journal. The normal release then blocks on the contract while the
contract preflight blocks on the pending expand migrations. For that case only,
dispatch the contract workflow with `allow_expand_catchup=true` after the normal
maintenance, backup, owner approval and an old-code compatibility review. It
applies the full pending chain in the same maintenance window, runs the
insert-only legal seed and the strict legal compliance gate, and records a
`contract-catchup` warning. The default remains `false`, and `pending-expand`
still fails without it.

### Rollback

`Production Rollback` accepts `previous` or a deployment ID. It refuses contract releases
and database outages. Auto-rollback in the release workflow is limited to schema-compatible
(smoke-failed) releases; it promotes the previous READY deployment and re-runs smoke.
Evidence records the rollback target and post-rollback smoke.

### Backup restore and drills (ISS-159)

An untested backup is a hope. Run the restore and rollback rehearsals **quarterly** and
after any change to `backup.ts`, `restore.ts`, `rollback.ts`, or the Vercel/Neon
providers. The owner is the drill operator until a second operator joins. Evidence is
committed under `reports/drills/`.

Restore into a **scratch** database, never production:

```bash
# Plan only (default): no restore, no writes.
npx tsx scripts/deploy/restore.ts --from-dump reports/releases/<tag>/backup.dump.gpg \
  --target-url "$RESTORE_SCRATCH_URL" --expected-migrations <n> \
  --baseline reports/drills/baseline.json --dry-run

# Execute into the scratch DB (it must already exist), then verify.
npx tsx scripts/deploy/restore.ts --from-dump reports/releases/<tag>/backup.dump.gpg \
  --target-url "$RESTORE_SCRATCH_URL" --expected-migrations <n> \
  --baseline reports/drills/baseline.json --ready-url https://<preview>

# A Neon branch is attached read-only for verification; promotion stays manual.
npx tsx scripts/deploy/restore.ts --from-branch <neon-branch-id> \
  --expected-migrations <n> --ready-url https://<preview>
```

`restore.ts` refuses the production endpoint (host + database) unless `--force` is
passed. The target is compared against **every** configured production identity
(`PROD_DATABASE_URL`, `PROD_DATABASE_URL_UNPOOLED`, `DATABASE_URL_UNPOOLED`,
`DATABASE_URL`); explicit `PROD_*` values are considered even when a local
`DATABASE_URL` is present. A pooled Neon URL and its direct endpoint are treated
as the same production endpoint, and an executable restore requires at least one
configured production identity; set `PROD_DATABASE_URL` to the production endpoint
for a production drill or the restore fails closed. `pg_restore` enters
database-restore mode via `--dbname` and receives credentials only through `PG*`
variables. The
baseline is `{"orders":N,"bookings":N,"users":N}` with `--tolerance-pct` (default 5) and must include at least one key. A missing `BACKUP_PASSPHRASE`, unreachable
branch, failed `pg_restore`, applied-count mismatch, row-count drift, or non-green
`/api/ready` fails the drill. An executable restore must configure at least one
acceptance check; an empty check set is never reported as PASS.

Rehearse rollback against a preview URL (the preview deployment and previous
deployment ID are operator inputs):

```bash
npx tsx scripts/deploy/rollback-drill.ts --tag v0.1.1 --previous v0.1.0 \
  --previous-deployment-id <dpl_previous> --preview-deployment-id <dpl_preview> \
  --preview-url https://<preview> --dry-run
npx tsx scripts/deploy/rollback-drill.ts --tag v0.1.1 --previous v0.1.0 \
  --previous-deployment-id <dpl_previous> --preview-deployment-id <dpl_preview> \
  --preview-url https://<preview> --execute
```

The preview must be a deployment of `--previous`. Both
`--previous-deployment-id` and `--preview-deployment-id` are resolved through
Vercel metadata; both must match the previous tag's commit, and the supplied
`--preview-url` must belong to the preview deployment (its URL or an alias). The
drill refuses to smoke a mismatch. It refuses a preview that resolves to
`PROD_APP_URL`/`APP_URL`, validates the rollback decision with `rollback.ts
--dry-run` against the bound previous deployment, and writes
`reports/drills/rollback-<date>.md`. Rollback and smoke child state is isolated
under `reports/drills/state` (the real release state is copied into the drill
root first); it never overwrites the real release's
`reports/releases/<tag>/smoke.json` or `state.json`.

Record N-1 compatibility for the last two tags:

```bash
npx tsx scripts/deploy/n1-check.ts --current v0.1.1 --previous v0.1.0
```

The previous journal must be an exact prefix of the current journal and every added
migration must be `expand`; the release workflow records the result in the release
state/evidence. A non-expand migration makes N-1 unsafe: use the separate contract
workflow instead.

The runbook is scripted and reads `.env.production` without printing values:

```bash
npx tsx scripts/drills/drill.ts restore --branch br-orange-field-bd22aow5 \
  --expected-migrations 7 [--scratch-url "$RESTORE_SCRATCH_URL"] [--execute]
npx tsx scripts/drills/drill.ts rollback --tag v0.1.2 --previous v0.1.1 \
  --previous-deployment-id <dpl_previous> --preview-deployment-id <dpl_preview> \
  --preview-url https://<preview> [--execute]
npx tsx scripts/drills/drill.ts n1 --current v0.1.2 --previous v0.1.1
```

The wrapper maps `DATABASE_URL`/`DATABASE_URL_UNPOOLED`/`APP_URL` to the `PROD_*`
guard variables, refuses a git-tracked env file, and passes the scratch URL as
`RESTORE_TARGET_URL` (never argv). Use `--env <file>` for a different file;
`--execute` performs writes (restore/rollback default to dry-run). The dump half
is skipped unless `--scratch-url` or `RESTORE_SCRATCH_URL` is set.

For the v0.1.1 first-release backup (pre-migration), use
`--expected-migrations 0`; post-migration backups use their applied count.
`backup.ts` now creates a read-only endpoint with each Neon branch, so the restore
can connect directly. A branch created before that change (including
`br-orange-field-bd22aow5`) needs a temporary read-only endpoint for the drill;
create it, run the verify, then delete it. `restore.ts` treats a missing
`drizzle.__drizzle_migrations` table as **0 applied**, not a failed restore.

### First production release checklist

1. Configure Neon, Vercel, and the GitHub `production` environment with the
   [deployment setup guide](DEPLOYMENT.md) and `npm run env:push:all`.
2. Have the authorized release operator confirm the actual schema state. A
   genuinely empty database (no relations in `public`, no applied journal, zero
   migrations in the plan) is a verified fresh bootstrap, and applies the full
   chain — including contract-phase migrations such as `0013_audit_immutability`
   — as its initial schema. An existing database must have a readable,
   hash/timestamp-matching journal prefix with 0007 expand pending and all legal
   tables absent. Both cases permit preflight deferral only; let the protected
   workflow perform backup **before** expand/seed, then require its strict legal
   gate before deployment. Do not run a manual out-of-band provisioning path.
   Outages, a non-empty database without a journal, partial/already-migrated
   broken schema and missing settings after migration remain BLOCK. Obtain owner
   review of both locales before commercial go-live. Known demo remains
   nonblocking even in a production runtime: whether unreviewed demo orders may
   be accepted there is an **open product/legal decision**, not approval conveyed
   by this checklist.
3. Confirm the release gate: repository variable `RELEASE_GATE_ENABLED=true`, the
   `production` environment exists with its required secrets, and this manual
   checklist is complete. Preflight records `SEC-C-release-gate`; an unset
   variable is a warning, not an authorization.
4. Ensure the tag's CI run has the required Full System Verification (all six
   gates), Schema drift, Migration phase and Migration rehearsal checks, and
   the pull request's GitGuardian result is green.
5. Publish the `v*` GitHub Release or dispatch the tag only after approval.
6. Approve the `production` environment.
7. Confirm the preflight, backup id, migration plan, deployment id, and smoke result in
   the evidence artifact.
8. Set `OWNER_SETUP_TOKEN`, claim the owner at `/[locale]/owner-setup`, remove the token,
   and redeploy.

### Secret rotation

Rotate `VERCEL_TOKEN`, `NEON_API_KEY`, `CRON_SECRET`, and `BACKUP_PASSPHRASE` after the
first successful release and on a schedule. Rotate provider webhook secrets in the
provider dashboard and Vercel together; update the GitHub `PROD_*` copies in the same
change so the audit matches runtime.

## Observability

- **Logs:** server modules emit one JSON line per event through
  `src/infrastructure/logging/logger.ts` (`level`, `time`, `scope`, `msg`, optional
  `requestId`/`userId`/`path`, `durationMs`, redacted fields). Set `LOG_LEVEL` to
  `debug|info|warn|error`; production defaults to `info`.
- **Correlation:** middleware accepts or generates `x-request-id`, returns it on the response, and
  forwards it for `/api` requests; `handleApi` also enters the request context so API logs carry it.
- **Readiness:** `/api/ready` reports `database` as blocking plus optional `storage`, `mail`, and
  `llm` component states (`ok|fail|not_configured`). Optional integrations do not remove the app
  from rotation.
- **CSP reports:** browsers post policy violations to `/api/csp-report`; the handler logs
  `scope="csp"` warnings with only the directive, URL origins, and source line (no paths,
  queries, or script samples). Use `CSP_REPORT_ONLY=true` for a report-only rollout and
  `CSP_REPORT_URI` to forward reports to an external collector.
- **Pending:** Sentry `SENTRY_DSN` capture and external uptime paging are not implemented yet; they
  require provider credentials and a deliberate alert-routing decision (ISS-158 Phase C/D).

## Troubleshooting

- `CONNECT_TIMEOUT localhost:5434` at server boot is a known transient with the Docker port proxy; retry the
  request/E2E run before investigating. If it persists, check `docker compose ps` and the db healthcheck.
- `EADDRINUSE :3000` means a dev/prod server is already running; stop it before `npm run start`/Playwright.
- MinIO health: `curl http://localhost:9002/minio/health/live`; Mailpit: `curl http://localhost:8026/api/v1/info`.

## Backups (local)

PostgreSQL data lives in the `bune-pgdata` Docker volume; MinIO in `commerce-minio`. For a portable dump:
`docker compose exec -T db pg_dump -U commerce commerce_bune > backup.sql`. Never automate destructive resets
without an explicit development-environment guard.

## Email, newsletter, and contact runbooks (ISS-127)

Companion references: [email providers](../guides/EMAIL-PROVIDERS.md) ·
[communications domain](../domains/communications.md)

### "No email is arriving in production"

1. `EMAIL_PROVIDER` must be `resend`, not `mailpit`/`smtp`. A release audit with
   `email-transport: warn` means the Mailpit escape hatch
   (`EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true`) is still set: mail is captured,
   not delivered.
2. `RESEND_API_KEY` present, and `EMAIL_FROM` (admin setting `email.fromAddress`,
   seeded from `EMAIL_FROM`) is a **verified** sender on the Resend domain.
   An unverified sender is rejected or silently filtered.
3. Check Resend's own delivery log for the message id. A terminal provider
   failure records `contact_messages.notification_status = 'failed'` with the
   error. An ambiguous failure (timeout, crash, or an unrecorded provider error)
   leaves `pending` with a retained claim and no recorded error; the inbox shows
   the pending/unknown badge and **no Retry control**. Reconcile a retained
   claim instead of retrying it.

### "A contact enquiry was stored but staff never saw it"

The row is safe. `/admin/contact` shows either `Notified: failed` with the
recorded error and a **Retry** control (terminal failure, no retained claim), or
a pending/unknown badge with no **Retry** control (the provider may have
accepted the send, so the claim is retained). Retry only the terminal failed
state; retrying a message that was already notified is a no-op by design (no
double notification). The visitor may already have received the acknowledgement
— the two emails have independent delivery state. Retry uses a database row lock
to serialize concurrent retries and deletion, but email delivery and database
commits are not atomic: a provider may accept a message before a timeout or
process failure. Verify provider delivery before retrying an uncertain attempt;
duplicate notifications remain possible. Deletion is rejected while initial
notification or acknowledgement is pending or a claim is retained. A process
crash or provider timeout can leave a row pending/unknown; use the audited
reconciliation command after provider investigation and worker quiescence before
clearing the state.

For a retained claim, do not use **Retry**. Load the intended production
settings, verify the selected database without printing credentials, and run:

```bash
# Node's env-file parser does not expand shell syntax, so unquoted ampersands
# in valid URLs are preserved.
node --env-file=.env.production -e 'const u = new URL(process.env.DATABASE_URL); console.log(u.host, u.pathname)'
node --env-file=.env.production --conditions=react-server --import tsx \
  scripts/reconcile-contact-delivery.ts \
  --id <contact-message-id> --actor-id <active-staff-user-id> \
  --notification <delivered|not_delivered|unchanged> \
  --acknowledgment <sent|failed|disabled|unchanged> \
  [--attempt-id <uuid>] [--acknowledgment-attempt-id <uuid>] \
  --confirm-provider-checked --confirm-workers-stopped
```

Do not source the production file with `.`/`source`: the shell interprets
unquoted `&` and other metacharacters. The command refuses a localhost
`DATABASE_URL` unless `--allow-local` is passed; use that only for a verified
disposable database. It requires both confirmation flags, an active
`contact:manage` actor, and at least one non-`unchanged` outcome. Use
`unchanged` for the delivery you are leaving fenced. Omit an attempt-id flag
only when the corresponding column is null.

Look up the retained ids without selecting message content:

```sql
select notification_status, notification_attempt_id, notification_attempt_started_at,
       acknowledgment_status, acknowledgment_attempt_id, acknowledgment_attempt_started_at
from contact_messages where id = '<contact-message-id>';
```

The command locks the row, requires the supplied attempt ids to match the
retained claims, checks the age of the delivery being resolved, clears only that
delivery's claim, and writes one `admin_audit_log` row. It records ids and
statuses only, never message content. A stale timestamp is not proof that no
send occurred: if provider investigation is inconclusive, leave the claim in
place and keep it pending.

### Rollback and the delivery freeze

The guarded rollback (`scripts/deploy/rollback.ts`) refuses while any retained
delivery claim exists. For a real promotion it takes an exclusive advisory lock
that blocks new claim transactions, sets
`app_settings.configuration["contact.deliveryFreeze"] = true`, promotes the
previous deployment, and keeps the freeze after a successful promotion. A
failed or aborted promotion clears it. The direct
`scripts/deploy/vercel.ts --rollback` path is disabled; use the guarded script.

While frozen, a new contact submission is stored with
`notification_status = 'pending'`, `notification_error = 'delivery frozen during
rollback'`, no attempt ids, and the acknowledgment disabled. The inbox shows
pending/unknown with no Retry, and retries are refused. This prevents a queued
submission from creating a claim the promoted pre-claim build would ignore.
The freeze record stores the generation, target deployment, and status. A
repeat rollback refuses while that status is `unknown`; verify the live
deployment and thaw it first. If the runner stops after the freeze write, read
the durable record directly:

```sql
select value->>'contact.deliveryFreezeGeneration' as generation,
       value->>'contact.deliveryFreezeTarget' as target,
       value->>'contact.deliveryFreezeStatus' as status
from app_settings where key = 'configuration';
```

A refused repeat rollback also reports the generation and target it found.

For an `unknown` status, inspect
`GET https://api.vercel.com/v9/projects/<projectId>?teamId=<teamId>&rollbackInfo=true`:

- If `lastAliasRequest.type` is `rollback` and
  `lastAliasRequest.toDeploymentId` equals the recorded target, with a terminal
  `jobStatus`:
  - `jobStatus = failed` and the claim-aware deployment that was serving is
    still live (verify the target is not live): the rollback did not promote.
    Thaw with `--confirm-no-promotion`.
  - `jobStatus = succeeded` (or the target was live): the promotion occurred.
    Forward-fix to a claim-aware build, verify it is live, then thaw with
    `--confirm-promoted-restored`. Do not thaw while a pre-claim target is live.
- If there is no rollback to the target and the claim-aware deployment that was
  serving is still live (verify the target is not live), the request did not
  promote. Thaw with `--confirm-no-promotion`.
- If the request is pending, in progress, or unreadable, wait and keep contact
  notifications frozen.

Clear the freeze only after a claim-aware build is live, using the generation
printed by the rollback (also recorded as `rollback.generation` in the release
state):

```bash
node --env-file=.env.production --import tsx scripts/thaw-contact-delivery.ts \
  --generation <generation>
```

For a verified non-promotion of an `unknown` attempt, add
`--confirm-no-promotion`. For a verified promotion followed by a restored
claim-aware build, add `--confirm-promoted-restored`. The command refuses an
unknown outcome without one of these attestations.

The thaw takes the same exclusive advisory lock as rollback, so it serializes
with a new promotion, and it refuses if the stored generation changed; a stale
thaw cannot clear a newer rollback's freeze.

Clearing the freeze alone does not make frozen submissions retryable: they are
pending with no attempt id. After the 30-minute cutoff, reconcile each one with
`--notification not_delivered --acknowledgment unchanged`; it becomes `failed`
and Retry is available (or delete it).

### "Someone wants to unsubscribe but has no link"

Re-send a welcome email by having them sign up again (a re-subscribe also clears
a previous unsubscribe), or generate the link from the admin session shell:

```bash
npx tsx -e 'import {buildUnsubscribeUrl} from "./src/modules/marketing/unsubscribe-token";
console.log(buildUnsubscribeUrl({baseUrl: process.env.APP_URL!, locale: "en",
  email: "customer@example.test", consentVersion: "support-request"}))'
```

Never delete the row: `unsubscribed` is the record that the address must not be
mailed. Deleting it means the next signup behaves like a first one.

### Unsubscribe links suddenly stopped working

`UNSUBSCRIBE_SECRET` rotated, or a link is older than 180 days. Both surface as
`expired`/`invalid` on the page with copy that tells the subscriber to reply to
any newsletter email. Rotating the secret invalidates **every** link already
sent; plan the rotation and expect support traffic.

### Contact form is returning 429 for a real visitor

The limiter allows 5 submissions per 10 minutes per fingerprint (client address,
or the address they typed). It is shared across instances. Counts expire on the
window boundary and need no intervention. If a whole office is behind one NAT
address, the limit is per address by design — the alternative is trusting a
header the client controls.

### Retention (ISS-163)

The daily `retention.purge` job runs through the `maintenance` queue. **Dry-run is
the default**: it counts due rows and changes nothing. Enforcement requires
`RETENTION_MODE=enforce`, owner sign-off, and a recorded dry-run:

```bash
npx tsx scripts/privacy-retention.ts --dry-run --json
# after sign-off:
RETENTION_MODE=enforce npx tsx scripts/privacy-retention.ts --enforce --json

# Audit rows are a separate, elevated maintenance action. Both the env opt-in
# and --purge-audit are required; the CLI uses DATABASE_URL_UNPOOLED and the
# role must be a superuser/table owner or the audit table is reported skipped.
DATABASE_URL_UNPOOLED=<direct-elevated-url> RETENTION_MODE=enforce \
  RETENTION_AUDIT_PURGE=1 npx tsx scripts/privacy-retention.ts --enforce --purge-audit --json
```

The daily job never purges `admin_audit_log`; an enforcement run without both
opt-ins reports the audit table as skipped. The audit purge must use the
`DATABASE_URL_UNPOOLED` direct/elevated maintenance credential; a
least-privilege runtime role reports the rows as skipped. Active
`admin_audit_log:<row id>` holds are preserved.

| Data                                             | Action                                                                                                                                                                |
| ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessions`                                       | delete 30 days after expiry                                                                                                                                           |
| `rate_limit_buckets`                             | delete after the window closes                                                                                                                                        |
| `jobs`                                           | delete 90 days after a terminal state                                                                                                                                 |
| `processed_webhook_events`                       | delete 90 days after processing                                                                                                                                       |
| `email_verification_tokens`                      | delete 30 days after expiry                                                                                                                                           |
| `privacy_requests` / `account_deletion_requests` | delete 5 years after closure                                                                                                                                          |
| `contact_messages`                               | delete after 2 years                                                                                                                                                  |
| `orders`/`payments`/`order_addresses`            | anonymize after 5 years; totals and line items remain                                                                                                                 |
| `bookings`                                       | anonymize PII after 2 years; schedule/status remain                                                                                                                   |
| `deliverables`                                   | delete the file after 2 years, detach metadata                                                                                                                        |
| `admin_audit_log`                                | 2 years unless held; the daily job reports it as skipped. Purge only with both `RETENTION_AUDIT_PURGE=1` and `--purge-audit` using an elevated maintenance credential |
| `newsletter_subscribers`                         | never time-purged; keep the suppression row                                                                                                                           |

`privacy_legal_holds` is loaded for every run; a held entity is skipped and the
count is visible in the job result. Never edit `RETENTION_MODE` in production
without an evidence bundle.

### ARCO request handling (ISS-163)

- Intake: account holders create their own request at
  `POST /api/v1/account/privacy-requests` (also listed by `GET`). Staff record
  email/offline requests in `/admin/arco`; do not create an account request on
  someone else's behalf without identity proof.
- Deadlines: the inbox computes 20 business days to respond + 15 business days
  to execute. Weekends are skipped and holidays are handled by an audited
  operator extension; do not silently edit a due date in the database.
- Identity proof: verify the requester before acting. Never paste identity
  documents into the request details field or audit log; record only the
  verification method and reference.
- Closing: resolving or rejecting requires a response summary. That summary is
  the record of the statutory answer.
- Rectification: an active rectification request shows "Correct contact data".
  Apply corrections only on open records: guest order email (account emails
  change through the verified email flow), an order shipping/billing address,
  or a booking customer name/email. Financial totals, line items, payments, and
  booking schedule/status are never rewritten.
- Response templates: `/admin/arco/templates` holds the approved wording for
  each type and outcome. Copy it into the response summary and replace
  `{{reference}}`; do not paste customer data into a template.
- Holds: hold storage and audited service helpers exist. Retention enforces
  holds for `order`, `booking`, `deliverable`, `privacy_request`,
  `account_deletion_request`, `contact_message`, `session`, and
  `admin_audit_log` entities. Jobs, rate-limit buckets, webhook events, and
  email tokens are not hold-checked; a hold on those is not protection.
  Enforcement stays off until an audited hold control and a procedure that
  serializes hold placement with an active run exist; do not place a hold while
  an enforcement run is active. The inbox does not yet expose a hold control; do
  not insert or edit `privacy_legal_holds` directly. Escalate a dispute to the
  privacy owner.
- Escalation: an overdue request is visible in the inbox. If the store cannot
  answer in time, record the reason in the note/response summary and escalate.
  A dedicated deadline-extension action is not shipped yet; do not edit due
  dates directly in the database.

### Email verification and change (ISS-163)

- Verification/change links are single-use and expire in 24 hours. Do not ask a
  customer to forward the link or paste the token into a ticket.
- If delivery fails, ask the customer to request a new link from the account
  security tab; the previous token is consumed and cannot be reused.
- A successful change signs every session out. The customer must sign in with the
  new address; the old address no longer authenticates.
- Support cannot mark an address verified manually. If a customer cannot receive
  mail, follow the delivery-provider runbook; do not bypass the token.

### Account deletion handling (ISS-163)

- The customer requests deletion in the account security tab or via
  `POST /api/v1/account/deletion`. The request is scheduled 30 days out and is
  cancellable until execution starts.
- Do not execute a deletion early. The delayed `privacy` job runs at the
  deadline; `/api/jobs/process` also sweeps due requests as a safety net.
- If a request is `blocked`, the cause is an open order or an upcoming/ongoing
  booking. The customer must resolve it; then cancel the blocked request and
  request again. Do not delete the order/booking to force the deletion.
- Execution keeps financial totals and line-item snapshots but removes direct
  identifiers, sessions, provider payloads, generated files, and the matching
  newsletter subscription. The `users` row becomes
  `deleted+<uuid>@invalid` and is inactive.
- Generated deliverable files are deleted before the DB anonymization commits.
  A storage failure leaves the request retryable; a repeated job run is safe.
- The request/cancel/block/completion events are auditable. Do not edit
  `account_deletion_requests` or anonymized rows directly.

## Admin commerce operations (ISS-117)

- **Low-stock threshold**: `storeConfig.inventory.lowStockThreshold`
  (`src/config/store.config.ts`, default `5`). Drives the dashboard low-stock KPI,
  the inventory-table row highlight, and the products-list stock badges. Change it
  there — it is read at render time, no migration needed.
- **Refunds**: the order detail page fulfills/cancels only; money movement back to
  the customer is manual at the payment provider (Stripe/Conekta dashboards) until
  the payout/refund integration lands (ISS-105 follow-up). Cancelling an order does
  not refund.
- **Variant retirement**: admin product edits deactivate omitted variants
  (`isActive = false`); nothing is hard-deleted, so historical order snapshots and
  in-flight carts keep resolving. To fully retire a product use the archive toggle.
- **Jobs KPI**: the dashboard counts `status = 'failed'` jobs; drain/retry via
  `/admin/jobs` (`drainJobsAction`) or the worker route.

## Legal release readiness (ISS-126)

Follow `docs/guides/LEGAL-COMPLIANCE.md` for owner identity, base/MX layering,
draft/review/publication and checkout acceptance. `compliance_mode` is a DB
setting, not an environment variable. Owner actions audit changes and invalidate
`legal`; CLI and dashboard bypass that cache and evaluate both supported locales.

Run `npx tsx scripts/check-legal-compliance.ts --report reports/legal-compliance.md`
with an explicit direct URL (`DATABASE_URL_UNPOOLED` preferred). Live invalid/
missing identity, TODO copy, unresolved tokens or missing reviewed immutable
publication blocks (exit 1). Known demo warns (exit 0). Unavailable DB or absent
settings blocks even when public pages render fallback drafts; no inference of
safe demo mode is allowed.

`release-audit.sh` appends Legal compliance and fails on a BLOCK in addition to all
ISS-118 criteria. `RELEASE_AUDIT_SKIP_DB_CHECK` exempts only the migration
count, **never** legal readiness. Actual readiness replaces the preflight seed-
existence placeholder. A second gate after migration/seed prevents deployment
if the resulting legal state is blocked. Its markdown is included in the existing
release evidence upload. Preflight alone can record `legal-bootstrap-readiness`
as WARN/SKIP for one of two proven pre-0007 states:

- a genuinely empty database: no legal tables, no `drizzle.__drizzle_migrations`
  journal, zero applied migrations in the plan, and zero relations in `public`;
- an exact committed journal prefix with matching hash/timestamp/count and
  `0007_legal_documents` still pending.

This does not clear the post-migration gate or the standalone CLI/audit; it only
permits backup and migration in their existing order. An absent journal is not
proof when any public relation exists. Preflight dry-run explicitly skips reads and
is not release clearance.

`--report` creates missing parent directories. All six public legal routes in
both locales are unconditional smoke checks; no `LEGAL_ROUTES_ENABLED` variable
is required. The former variable read returned HTTP 403, so its production value
is unverified, not assumed false. No variable was changed.

Archive recovery is in the owner editor: **Restore to draft**, then edit, explicitly
review and publish. CAS/audit/versioning and immutable withdrawal boundaries
prevent silent republishing; never delete history as a recovery procedure. On a
DB/settings outage the layout retains an unavailable-identity block, including
on cold starts, rather than hiding required MX disclosures. Generic legal outage
diagnostics are coalesced per process until a successful read.

This implementation does not set `RELEASE_GATE_ENABLED`, change secrets, dispatch
a release or modify production DB data. Keep release enablement separate until
the protected environment, all production/provider/backup secrets and first-release
checklist are ready and the owner authorizes it. No production readiness is
claimed from local fixtures or a passing demo check.

## Incident response

Audit G-I01: this section is the runbook of record for production incidents.
Keep it short enough to read during an incident.

### Severity

| Sev       | Definition                                                                 | Response                        | Comms                                          |
| --------- | -------------------------------------------------------------------------- | ------------------------------- | ---------------------------------------------- |
| **SEV-1** | Checkout, payment webhooks, or auth broken; data loss or exposure          | Drop everything, mitigate first | Status page + affected customers within 30 min |
| **SEV-2** | Feature degraded, no data loss (e.g. newsletter, deliverables, admin slow) | Start within 1 business hour    | Status page if customer-visible                |
| **SEV-3** | Cosmetic, single-customer, or internal-only                                | Next business day               | None required                                  |

### First 30 minutes (SEV-1)

1. **Confirm** — `curl -sf https://<prod>/api/ready` (503 = DB unreachable);
   `/api/health` (200 = process alive). Open `https://<prod>/en/status` next to
   it: the page probes each dependency independently and stays up when the
   database does not, so it tells you _which_ component is failing without a
   dashboard. Check the Vercel deployment list for a release that started around
   the incident time.

   Read the component table with its limits in mind (see **Status page** below):
   `email` operational means _a transport resolved_, and `storage` operational
   means _S3 is configured_ — neither proves a message was delivered or an object
   was written. When email is suspect, confirm against the provider's own status
   and delivery logs before concluding anything, because this page cannot.

2. **Decide rollback vs. fix** using this tree:
   - Release within the last 60 min and the symptom started with it → **rollback now**
     (`gh workflow run rollback.yml -f target=<previous-tag>`), then investigate.
   - Contract migration in the window → rollback is refused by design; go to
     **restore** (`scripts/deploy/backup.ts` artifacts) and see
     `docs/guides/DATABASE-MIGRATIONS.md`.
   - Infrastructure (Neon/Vercel/S3/provider) → enable maintenance mode
     (`OPERATIONS.md` → Maintenance mode) so traffic sees an honest 503.
3. **Contain sessions** — revoke the affected user's sessions (or all sessions)
   from `/admin/users`. Revocation revalidates the actor/session/current role
   inside a containment lock; a request admitted before containment fails closed.
   It does not stop a login already in progress from issuing a new session; repeat
   revocation if needed, and rotate `BETTER_AUTH_SECRET` for a global credential
   reset. A key rotation is not a database-coordinated containment event for
   requests already admitted in an old process.
4. **Preserve evidence** — export the failing request IDs, Vercel build logs,
   and `reports/verify-*.md` before touching state.
5. **Communicate** — link customers to `/<locale>/status` and say the impact,
   start time, and next update time. Never promise an ETA you have not verified.

### Status page

`/<locale>/status` is public, `force-dynamic` (a cached status page is worse than
none), linked from the footer and every error boundary, and **exempt from
maintenance mode** — the moment it matters most is the moment maintenance is on.

It reports four components in a fixed order:

| Component    | What `operational` means                                                                                                    |
| ------------ | --------------------------------------------------------------------------------------------------------------------------- |
| Storefront   | The page was served by the running deployment.                                                                              |
| Database     | A `select 1` answered through the shared pool within 2s.                                                                    |
| Email        | A transport resolved and it is one that delivers in production. Mailpit in production is **degraded**, never green (G-S04). |
| File storage | Configured. Presence is checked; nothing is written.                                                                        |

Limits worth knowing during an incident:

- It probes through the **shared pool**, so a warm connection can answer while
  new connections are refused. It is deliberately _more forgiving_ than
  `/api/ready`; trust readiness for "can we serve", the page for "which piece".
- It does **not** announce an incident. Declaring one is a human decision (a
  two-minute blip during a deploy is not a SEV-1); the page reports facts.

### On-call

Single-owner project at this stage, so the rotation is one name — but it is still
a rotation, and it is written down rather than assumed:

| Role      | Who              | Reachable via                                  | Covers                     |
| --------- | ---------------- | ---------------------------------------------- | -------------------------- |
| Primary   | repository owner | paging path in ISS-158 Phase D (email → phone) | everything, 24/7           |
| Secondary | none yet         | —                                              | add at the second operator |

**Alert routing, honestly stated.** There is currently **no pager**: the signal is
the Vercel deployment notification and provider email. ISS-158 Phase D (external
pinger on `/api/ready` + escalation to phone) is the open item, and until it
lands the realistic detection path is a customer report — which is exactly what
audit G-O03 said. When the pinger exists, the SEV-1 target is a human reached
within 5 minutes; the drill in
`reports/drills/incident-outage-2026-12-09.md` could not measure that and says so.

When a second operator joins: promote them to Secondary, split the week, and add
the rotation dates here. A rotation nobody can read is not a rotation.

### Game day (quarterly)

The drill **asserts** a specific environment; it does not create one. Run the
phases one at a time, changing the environment between them, or every phase will
fail against the wrong world:

| Phase | Induce this first                                           | Command                                                                         |
| ----- | ----------------------------------------------------------- | ------------------------------------------------------------------------------- |
| 1     | healthy database                                            | `npx tsx scripts/deploy/incident-drill.ts --base-url <target> --phase nominal`  |
| 2     | `MAINTENANCE_MODE=false`; every postgres PID `SIGSTOP`ped   | `… --phase outage`                                                              |
| 3     | still frozen; `MAINTENANCE_MODE=true` and redeployed        | `… --phase maintenance`                                                         |
| 4     | postgres `SIGCONT`; `MAINTENANCE_MODE=false` and redeployed | `… --phase recovery`                                                            |
| 5     | a release tag and its live deployment (see below)           | `gh workflow run rollback.yml -f tag=<v*> -f target=previous -f reason="drill"` |

Running it with no `--phase` executes all four assertions against one
environment, so at least one always fails. That is the script being honest, not
a bug.

Use an **isolated database host**. `pgrep -f postgres` matches every cluster on
the machine; on a shared host that freezes unrelated databases, which is how a
drill becomes an incident. It also matches the shell running the freeze command,
which then SIGSTOPs itself and appears to hang. Resolve the PIDs first:

**Freeze** (phase 2, and keep it frozen through phase 3):

```bash
# Match on process *name*, not command line, so a database or role whose name
# contains "grep" is not silently dropped — dropping one backend leaves a pooled
# connection answering and the drill never creates the outage.
PIDS=$(ps -eo pid,comm | awk '$2 ~ /^postgres$/ {print $1}')
echo "freezing: $PIDS"          # must include the master (`bin/postgres -D ...`)
for p in $PIDS; do kill -STOP $p; done
```

Do **not** resume until the outage _and_ maintenance checks have run. Pasting a
freeze and a resume as one block means the database comes back before either
check executes, and both pass for the wrong reason.

**Recover** (phase 4, after the checks):

```bash
for p in $PIDS; do kill -CONT $p; done
```

Freeze **all** postgres PIDs, not just the postmaster: the client backends keep
serving pooled connections, so freezing the postmaster alone produces a false
`nominal` pass. A stopped process stays stopped until `SIGCONT` — if a run looks
hung, check `ps -o stat -p <pid>` for `T` before blaming the database. See
`reports/drills/incident-outage-2026-12-09.md`.

**Probe `/status` as a signed-in visitor too, not just with `curl`.** The first
run of this drill only ever used anonymous requests, and missed that the page
never answered for a visitor with a session cookie — the locale layout resolves
the session from the database for every page. The visitors most likely to check
a status page during an incident are the ones who are logged in. Keep a
session cookie from a seeded account and repeat the phase-2 check with it:

```bash
# Sign in through the UI, then copy the `commerce_session_user` cookie value.
curl -s -o /dev/null -w "%{http_code} %{time_total}s\n" \
  -H "Cookie: commerce_session_user=$SESSION" https://<target>/en/status
```

The page must answer in about the probe timeout either way (ADR-044). The drill
CLI has no cookie option by design — it asserts anonymous reachability — so this
is a manual step, and a `curl` that answers in 2s is the pass condition.

**Phase 5, rollback, needs a live release.** ISS-164 asks the game day to
simulate outage → maintenance → rollback → review, and rollback is the phase most
likely to be fiction. `rollback.yml` takes a release tag and a target deployment
(`previous` or a Vercel deployment ID) and refuses contract migrations by design.
A sandbox cannot supply either.

**Current blocker (2026-12-09, recorded rather than skipped).** The only tag is
`v0.1.1`, and no production deployment has been released against it, so there is
no `previous` target to roll back to. The drill therefore covers phases 1–4 and
**phase 5 is unverified**. It becomes runnable the first time a release ships and
a second tag follows it; until then, treat "rollback works" as an untested claim.
This is the same class of gap as the paging path: the procedure exists, the
dependency does not.

Then write the review. Fix whatever the drill finds in the runbook itself: the
first run of this drill found `/status` gated behind maintenance mode, and a
later one found it unreachable for signed-in visitors.

### Post-incident review (within 5 business days, SEV-1/SEV-2)

Blameless, one page, from
[`docs/operations/incidents/_TEMPLATE.md`](incidents/_TEMPLATE.md), stored as
`docs/operations/incidents/YYYY-MM-DD-<slug>.md`. One file per SEV-1/SEV-2.

The template exists so the review answers the same questions every time. The
parts that are easy to skip and matter most:

- Timeline (UTC, one line per event, include the detection time)
- Customer impact (duration, affected surface, estimated orders/messages)
- Root cause (why the code/config allowed it, not who typed it)
- What detected it (if a customer did, that is the finding)
- Action items with issue numbers (link ISS-…), owner, and due date
- Did any audit finding predict this? Link it — that closes the loop.

The first entry is
[`2026-12-09-database-outage-drill.md`](incidents/2026-12-09-database-outage-drill.md),
a drill rather than a real incident, so that the process has been used before it
is needed.

### Dump fallback secret handling

The release backup dump fallback requires a POSIX runner. It passes a sanitized
connection URI without a password through `PGDATABASE` and writes the escaped
password to a private `PGPASSFILE` in a 0700 temporary directory. The dump is
created there, checked with `pg_restore --list`, encrypted, and only then
published in the release directory. The temporary directory and an incomplete
publish file are removed on normal completion or caught failure. Child-process
output is not included in backup failure logs. PostgreSQL connection parameters
in the environment may still be visible to privileged processes; use an isolated
runner and restrict access to release artifacts and encryption keys.

Abrupt runner termination or SIGKILL can leave the temporary directory and
plaintext dump behind. Use encrypted ephemeral runner storage and an operator-
controlled cleanup/retention policy; do not collect temporary files as CI
artifacts. GitHub-hosted runners are destroyed after the job; on self-hosted
runners the operator must clear abandoned `release-backup-*` temp directories and
keep the runner temp volume ephemeral and encrypted. A catalog listing is not a
restore test. Real dump/encryption/restore and artifact-access verification
remain pre-production release gates (#80).

### Staged audit-log guard (contract migration 0013)

Migration 0013 blocks non-superuser audit row modification and truncation, except
the existing nested actor foreign-key nulling on user deletion. It is a contract
migration and blocks the standard release flow until the separately authorized
contract process is used. Do not apply before verifying runtime and owner grants,
retention/actor-attribution requirements, old-version compatibility and backup
and rollback procedures. Removing guards is a privileged schema operation, not
a code rollback. Superusers and table owners can bypass the control; a runtime
role must not possess those capabilities. Independent audit export, alerting and
privacy/retention approval remain open pre-production release gates.
