# Operations Runbook

## Local services (docker-compose.yml)

| Service | Host port | Notes |
|---|---|---|
| PostgreSQL 16 | 5433 | db `commerce`, user/password `commerce` |
| MinIO API / Console | 9002 / 9003 | credentials `commerce` / `commerce-dev` |
| Mailpit SMTP / UI | 1026 / 8026 | captures all local mail; HTTP API `/api/v1/send` |

Ports are remapped deliberately; update compose, `.env.example`, `.env.local` and `scripts/doctor.sh` together.

## Database

- Schema source of truth: `src/infrastructure/db/schema.ts` (ADR-029).
- Migrations (journaled): `drizzle/0000_nervous_sally_floyd.sql`, `0001_tearful_hellcat.sql` (booking/collaborator
  tables + product/order columns), `0002_lush_scrambler.sql` (booking reminder stamps).
- Commands: `npm run db:generate` (from schema), `npm run db:migrate` (applies journal), `npm run db:studio`.

### Two seeders (different fixtures)

```bash
npm run db:seed            # integration fixtures: admin@commerce.local, classic-hoodie
npx tsx scripts/seed.ts    # storefront/E2E fixtures: admin@example.com, customer/collaborator,
                           # booking + digital products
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
