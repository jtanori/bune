# Operations Runbook

## Local services (docker-compose.yml)

| Service             | Host port   | Notes                                            |
| ------------------- | ----------- | ------------------------------------------------ |
| PostgreSQL 16       | 5433        | db `commerce`, user/password `commerce`          |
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

## Production release gate (ISS-118)

`scripts/release-audit.sh` is the release gate distinct from the PR test gate. It runs the six
`verify.sh` gates (including the themed Gate 6b) plus four audit checks and writes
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
run the audit with the explicit exemption and verify applied migrations through your
normal deploy channel instead:

```bash
RELEASE_AUDIT_SKIP_VERIFY=1 RELEASE_AUDIT_SKIP_DB_CHECK=1 bash scripts/release-audit.sh
```

`RELEASE_AUDIT_SKIP_DB_CHECK=1` passes `--no-db` to `check-migration-safety.ts`,
which reports `migration-applied` as `skip` (block-severity checks only fail the
audit on `fail`). Journal/file/snapshot consistency and destructive-op scanning
still run. Do not leave this exemption enabled permanently.

### Severity matrix

**BLOCK** (any failure exits 1):

| Variable | Rule |
|---|---|
| `DATABASE_URL` | present; `postgres://` or `postgresql://`; not localhost/127.0.0.1 |
| `NEXT_PUBLIC_APP_URL` / `APP_URL` | present; `https://`; not localhost |
| `STRIPE_WEBHOOK_SECRET` | required when `STRIPE_SECRET_KEY` is set; no dev/CI default |
| `CONEKTA_WEBHOOK_SECRET` | required when `CONEKTA_PRIVATE_KEY` is set; legacy `CONEKTA_SECRET_KEY` accepted; no dev default |
| `CRON_SECRET` | present (fail-closed worker) |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | present; not `commerce`/`commerce-dev` |
| `SMTP_HOST` | present; not localhost |

**WARN** (collected, non-fatal):

| Check | Behavior |
|---|---|
| `LLM_API_KEY` absent | AI deliverables fall back to deterministic |
| `LLM_API_KEY` set without `LLM_MODEL`/`LLM_BASE_URL` | half-configured warning |
| `SENTRY_DSN` / `ANALYTICS_ID` absent | optional monitoring warning |
| `S3_ENDPOINT` localhost | production storage endpoint warning |
| `CRON_SECRET` shorter than 16 chars | weak-secret warning |
| `MAINTENANCE_MODE` invalid | must be `true` or `false` |
| `DATABASE_URL` pooled without `DATABASE_URL_UNPOOLED` | migrations/admin scripts will use the pooler |
| Neon URL without `sslmode=require` | TLS should be explicit |

Other audit checks: log-hygiene/OPENAI-boundary/committed-credentials/localhost-config
(`check-security-smoke.ts`), journal/file/snapshot consistency + applied migrations + destructive-op
allowlist (`check-migration-safety.ts`), and an empty `VERIFICATION-DEBT.md`
(`check-verification-debt.ts`).

### Release workflow (`.github/workflows/release.yml`)

- It is the **only** workflow permitted to use `environment: production`; any future deploy step
  must live in this job.
- The six verification gates run against ephemeral Docker services. The audit step then receives
  the production secrets (`PROD_*`) and checks the real env contract, security posture, and
  applied migrations. It never migrates or seeds production.
- Enable it after configuring the `production` environment secrets and setting the repository
  variable:

  ```bash
  gh variable set RELEASE_GATE_ENABLED --body true
  ```

- Required environment secrets: `PROD_DATABASE_URL`, `PROD_NEXT_PUBLIC_APP_URL`, `PROD_APP_URL`,
  `PROD_STRIPE_SECRET_KEY`, `PROD_STRIPE_WEBHOOK_SECRET`, `PROD_CONEKTA_PRIVATE_KEY`,
  `PROD_CONEKTA_WEBHOOK_SECRET`, `PROD_CRON_SECRET`, `PROD_S3_ENDPOINT`,
  `PROD_S3_ACCESS_KEY_ID`, `PROD_S3_SECRET_ACCESS_KEY`, `PROD_S3_BUCKET_NAME`, `PROD_SMTP_HOST`,
  `PROD_SMTP_PORT`, and optionally `PROD_LLM_API_KEY`, `PROD_LLM_MODEL`, `PROD_LLM_BASE_URL`,
  `PROD_SENTRY_DSN`, `PROD_ANALYTICS_ID`.
- `reports/release-audit.md` is uploaded as the `release-audit` artifact.

## Troubleshooting

- `CONNECT_TIMEOUT localhost:5433` at server boot is a known transient with the Docker port proxy; retry the
  request/E2E run before investigating. If it persists, check `docker compose ps` and the db healthcheck.
- `EADDRINUSE :3000` means a dev/prod server is already running; stop it before `npm run start`/Playwright.
- MinIO health: `curl http://localhost:9002/minio/health/live`; Mailpit: `curl http://localhost:8026/api/v1/info`.

## Backups (local)

PostgreSQL data lives in the `commerce-pgdata` Docker volume; MinIO in `commerce-minio`. For a portable dump:
`docker compose exec -T db pg_dump -U commerce commerce > backup.sql`. Never automate destructive resets
without an explicit development-environment guard.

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
