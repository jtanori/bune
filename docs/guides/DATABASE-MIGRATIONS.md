# Database Migrations (Neon + Drizzle)

This guide is the operational companion to ADR-003 and ADR-029. It covers the two
connection URLs, the expand/contract policy, the phase annotations enforced by the
release audit, and the maintenance-mode window.

> **ISS-123 implementation status:** §A.2 (runtime client options), §B (migration
> paths), §C (phase/destructive enforcement), §E (maintenance mode), and §F (env
> diagnostics) are implemented. Only the real Neon branch smoke (DBM-AC-10) is pending
> credentials; it is recorded as `BLOCKED` when they are unavailable.

## Two URLs, two jobs

| Purpose                                           | Environment variable    | Neon endpoint                                  |
| ------------------------------------------------- | ----------------------- | ---------------------------------------------- |
| Application traffic                               | `DATABASE_URL`          | Pooled (`-pooler`, PgBouncer transaction mode) |
| Migrations, Drizzle Kit, `pg_dump`, admin scripts | `DATABASE_URL_UNPOOLED` | Direct (no `-pooler`)                          |

Resolution order for migrations (`src/infrastructure/db/urls.ts`):

1. `DATABASE_URL_UNPOOLED`
2. `DIRECT_DATABASE_URL`
3. `POSTGRES_URL_NON_POOLING`
4. `DATABASE_URL`
5. local compose default (`postgres://commerce:commerce@localhost:5434/commerce_bune`)

Never run a migration through the pooled endpoint. `scripts/check-migration-safety.ts`
warns when the resolved migration URL is pooled.

Local development is unchanged: `DATABASE_URL` points at the Docker database on port
5434, and `DATABASE_URL_UNPOOLED` may stay empty.

## Commands

```bash
npm run db:generate   # generate SQL + journal from schema.ts
npm run db:migrate    # apply pending migrations through the direct URL
npm run db:studio     # Drizzle Studio through the direct URL
```

`scripts/setup.sh` runs migrations only when every configured URL is the local compose
default. It refuses to migrate a remote/Neon database from local setup.

`tsx` scripts do not auto-load `.env.local`. To migrate a remote database deliberately,
export `DATABASE_URL_UNPOOLED` in the shell (or run through the release workflow).

### Local fork database handoff (5433 `commerce_bune` → 5434 `bune-db`)

Moving the fork from the shared upstream stack to its own volume is a data handoff, not a
routine setup step. Identify and verify both sides:

1. **Identify the source.** Confirm the source container/volume and that the source
   database is the fork's `commerce_bune`, not upstream's `commerce`:
   `docker inspect commerce-db`; `SELECT current_database()` must return `commerce_bune`.
2. **Quiesce writers.** Stop the app and any E2E/integration run that writes to the source.
   Do not dump while a writer is active; later writes would be missing from the destination.
3. **Snapshot and restore.** Dump the source on port 5433 and restore into an empty
   destination on 5434, stopping at the first error:

   ```bash
   pg_dump -h localhost -p 5433 -U commerce -d commerce_bune \
     --no-owner --no-privileges -f commerce_bune.sql
   psql "$DATABASE_URL_UNPOOLED" -v ON_ERROR_STOP=1 --single-transaction -f commerce_bune.sql
   ```

   The destination must be empty before the restore. If setup already migrated or seeded
   it, drop and recreate `commerce_bune` in `bune-db` first. Keep the source container and
   `commerce-pgdata` volume untouched.

4. **Verify before accepting.** Compare source/destination `users`, `products`, `orders`, and
   `drizzle.__drizzle_migrations` counts; run migrations with an explicit
   `DATABASE_URL_UNPOOLED` for the destination and re-check the count. Setup seeds only a
   fresh database; the legal seed is idempotent.
5. **Recovery.** If verification fails, stop the `bune` stack and point `.env.local` back at
   `localhost:5433/commerce_bune`; the old container/volume still holds the source. Do not
   delete the old volume until the destination has been accepted and exercised.

Local E2E uses a separate disposable `commerce_bune_test` database (`E2E_DATABASE_URL`);
`setup.sh` creates, migrates, and seeds it. E2E must never write into the preserved
development database.

## Expand/contract policy

1. **Expand first.** Add nullable columns, tables, indexes, and new code paths. Old code
   must keep working against the expanded schema.
2. **Dual-write during the transition.** When splitting or replacing a field, write the
   legacy and new fields until the legacy field is no longer read.
3. **Contract later.** Drop/rename/`SET NOT NULL`/type changes happen in a separate
   migration after at least one release in which the old code is gone, and after a
   backup or Neon branch exists.
4. **Never drop a field in the same migration that introduces its replacement.** Example:
   add `first_name`/`last_name`, keep and dual-write `full_name`, then remove `full_name`
   only after the new code is live and verified.
5. **Phase markers.** New migrations must carry a SQL comment:
   - `-- migration-phase: expand`
   - `-- migration-phase: contract`
6. **Rollback is forward.** Drizzle does not generate automatic down migrations.
   Rollback is redeploying the previous code against the expanded schema. A Neon
   branch/snapshot is the recovery point for data loss.

## Phase and destructive annotations

Every migration added after the frozen legacy set (`0000`–`0005`) must declare a phase.
Destructive or blocking operations additionally require the contract phase and a reason:

```sql
-- migration-phase: contract
-- allow-destructive: remove the legacy full_name column after the dual-write release
ALTER TABLE users DROP COLUMN full_name;
```

The checker flags:

- `DROP TABLE`
- `TRUNCATE`
- `DELETE FROM`
- `ALTER TABLE ... DROP COLUMN`
- `ALTER TABLE ... RENAME COLUMN`
- `ALTER TABLE ... ALTER COLUMN ... TYPE`
- `ALTER TABLE ... ALTER COLUMN ... SET NOT NULL`
- `DROP CONSTRAINT`

An expand migration with any of these fails the audit. Comments are ignored when
scanning for operations.

### Unique-index preflight

A unique index can be an expand migration but still fail on existing data.
Migration `0021_product_variant_sku_lower_unique.sql` adds the functional unique
index used by the case-insensitive import SKU match. Before a release that
applies it, run:

```sql
select lower(sku) as sku, count(*)
from product_variants
group by 1
having count(*) > 1;

select sku
from product_variants
where sku <> btrim(sku);
```

Any first-query row is a case-only SKU collision; any second-query row has
leading/trailing whitespace that the import lookup would not match. Resolve both
before applying the migration; do not drop the index or weaken the constraint.
The migration repeats the check and fails closed if new rows slip in, then builds
the unique index. The build takes a short write lock on `product_variants`; run
it in the normal expand window for a catalog-sized table. The seed and admin
writers trim SKUs, so new rows stay compatible.

## Release sequencing

1. Preflight and audit run before any migration.
2. A backup (Neon branch or verified dump) is created and recorded.
3. **Expand** migrations run through the direct URL.
4. The applied-migration count and journal hash are checked.
5. The new code deploys.
6. **Contract** migrations run only in a separate workflow, after the compatible code is live,
   with a maintenance window and owner approval.

See `docs/adr/ADR-021-cicd-deployment.md` and ISS-128 for the full release contract.

### Booking 0021 application-first cutover

Migration `0021_booking_valid_time_range` remains an intentionally journaled contract migration. Main also contains the separate expand migration `0021_product_variant_sku_lower_unique` at journal index 21; the booking migration retains its tag and is journal entry 22. The numeric prefix in these migration tags is not the journal index. First complete an ordinary release from a product-only tag that applies the SKU expand migration, then use that successful release tag as `--previous-tag` for the booking cutover. The booking release must be based on a journal containing both entries, with the product migration already applied so booking 0021 is the **only** pending entry.

For an existing database where `0021_booking_valid_time_range` is the **only** pending journal entry, the protected Production Release workflow has a manual application-first mode: it verifies the exact pending plan, backs up, skips all migrations, deploys the exact compatible tag, and requires the app-first post-deploy smoke to pass. That smoke is the only mode that accepts a deferred contract: it requires booking 0021 to be the sole pending migration and asserts the applied count is exactly one behind the tag journal (for example `22/23 applied`). Normal smoke and contract-mode smoke remain strictly fully applied. The app-first mode remains fail-closed if the database is fresh, if the product expand or any other migration is still pending, or if booking 0021 is already applied. The ordinary release path still blocks on a pending contract migration, and `db:migrate` is not bypassed. Do not use contract catch-up as a shortcut for this sequence.

After that first release succeeds, the same workflow calls the protected contract workflow.
It waits for a second production-environment approval, verifies maintenance mode before and
immediately before migration, takes another backup, applies the contract migration, verifies
both named booking constraints and the applied journal, and runs contract-mode smoke checks.
If the app-first release or its smoke fails, the contract job does not start. Once contract
migration starts, release state records the migration as `applying`; rollbacks stay blocked
until the DB state is verified.

The launcher coordinates this order but does not change production environment settings:

```bash
npm run deploy:booking-0021-cutover -- \
  --tag v0.2.0 --previous-tag v0.1.9 --base-url https://shop.example.com
# Inspect the printed plan. Only the explicit flag dispatches production work:
npm run deploy:booking-0021-cutover -- \
  --tag v0.2.0 --previous-tag v0.1.9 --base-url https://shop.example.com --execute
```

The tags must exist locally and the previous tag must be an ancestor. The script dispatches
the workflow on `main`, waits for the full release-plus-contract run, and verifies that the
storefront and readiness endpoint return to 200 after maintenance is disabled. Before
approving the contract job, an operator must set `MAINTENANCE_MODE=true` and redeploy; after
the contract workflow succeeds, set it back to `false` and redeploy. If maintenance is not
active, the workflow stops before the migration. The launcher never changes Vercel settings,
connects to the production database, or applies a migration itself.

### Fresh empty database

A genuinely new database — no `drizzle.__drizzle_migrations` journal and no
relations in the `public` schema — applies the **entire chain**, including
contract-phase migrations, as its initial schema. There is no prior data or
running code to protect. Preflight and `db:migrate` allow this only after
verifying emptiness; an existing database with a missing, partial, or ambiguous
journal still blocks.

A contract migration that cannot apply to a fresh database is invalid. Test the
full chain against a disposable empty database before adding one.

### N-1 compatibility

Before a release, the previous tag's journal must be an exact prefix of the
current journal and every migration added since must be `expand` (old code keeps
running during the soak):

```bash
npx tsx scripts/deploy/n1-check.ts --current v0.1.1 --previous v0.1.0
```

A non-expand migration fails the check; ship it through the separate contract
workflow after the expand release has soaked. The release workflow records the
result in the release state/evidence.

### Catch-up contract window (existing database far behind)

The normal order is an expand release first, then the separate contract workflow. An
existing database that missed several releases can have a contract in the middle of the
pending journal, with expand migrations on both sides. There the normal release blocks on
the pending contract and the contract preflight blocks on the pending expand migrations —
a deadlock, not a reason to bypass either gate.

The explicit catch-up exception is the `allow_expand_catchup` input on
`contract-migration.yml` (or `ALLOW_CONTRACT_EXPAND_CATCHUP=true` for a dry run):

1. Confirm maintenance mode is active, and review old-code compatibility with the contract.
2. Take the pre-contract backup.
3. Dispatch the contract workflow with `allow_expand_catchup=true` plus the normal
   `confirm_contract` and `n1_verified` approvals.
4. The workflow applies the **full pending chain** in journal order — expand, contract,
   expand — inside the same maintenance window. It then runs the insert-only legal seed and
   the strict legal compliance gate, because the expand release that normally does that is
   folded into this window. The post-contract applied-count and smoke checks require the
   whole journal, so catch-up is a single jump rather than a partial prefix.
5. Disable maintenance, then run the normal release to deploy the code at that tag.

The default stays fail-closed: without the explicit input, `pending-expand` still blocks.
Use catch-up only after confirming that the deployed older code tolerates the contract
change; maintenance mode hides the storefront but admin and readiness endpoints stay
reachable.

### Restore drill

`scripts/deploy/restore.ts` restores a recorded Neon branch or encrypted dump
into a scratch database and verifies the applied-migration count, row counts
(`orders`/`bookings`/`users` within a tolerance), and `/api/ready`. It refuses
the production endpoint (host + database) unless `--force`. See
[`OPERATIONS.md`](../operations/OPERATIONS.md) → "Backup restore and drills" for
the quarterly cadence and exact commands.

## Maintenance mode

`MAINTENANCE_MODE=true` is a storefront availability switch, never an auth bypass.

| Surface                                         | Behavior                                                       |
| ----------------------------------------------- | -------------------------------------------------------------- |
| Storefront pages (`/en`, `/es-MX/...`)          | `503` HTML, `Retry-After: 3600`, `X-Robots-Tag: noindex`       |
| `/api/v1/*`                                     | `503` JSON `maintenance_mode`                                  |
| `/api/jobs/process`                             | `503` JSON `jobs_paused`                                       |
| `/api/webhooks/stripe`, `/api/webhooks/conekta` | `503` - they are behind `/api/*`; the provider retries         |
| `/[locale]/admin`, `/[locale]/login`            | Reachable (normal auth still applies)                          |
| `/[locale]/owner-setup`, `/[locale]/status`     | Reachable (status must survive the outage it reports)          |
| `/api/health`, `/api/ready`                     | Reachable                                                      |
| `/spec*`                                        | Reachable                                                      |
| `/_next/*`, static assets                       | Reachable                                                      |
| Any path ending in a file extension             | Reachable - treated as an asset by `isMaintenanceBypassedPath` |

Admin screens that call `/api/v1` (for example a product image upload) fail during the
window even though `/admin` itself is reachable.

Only the literal lowercase `true` enables maintenance mode. The flag is read at request
time. On Vercel, changing it requires a redeploy - and because `env:push` skips empty
values, pushing a blank does **not** clear a remote `true`: set
`MAINTENANCE_MODE=false` **in the file you are pushing** and run
`npm run env:push:vercel -- --file <file> --apply --force --only MAINTENANCE_MODE`, or
remove the variable in the dashboard, then redeploy. Keep `--only`: `--force` alone
rewrites every nonempty value in the file. A `MAINTENANCE_MODE=false` shell prefix does
not work — the script reads the parsed file, not `process.env` — and the parser accepts
`export MAINTENANCE_MODE=…`, which a naive `sed 's/^MAINTENANCE_MODE=/'` misses.

### Maintenance-window runbook

1. Set `MAINTENANCE_MODE=true` and redeploy the **current** code.
2. Confirm the storefront returns 503 and `/api/ready` is still 200.
3. Take the pre-migration backup.
4. Run the expand migration.
5. Deploy the new code.
6. Run smoke checks.
7. Set `MAINTENANCE_MODE=false` and redeploy.
8. Schedule the contract migration for a later release.

Prefer expand/contract over maintenance mode. Use the window only for a breaking change
that cannot be made backward-compatible.

## Troubleshooting

- **`prepared statement already exists`**: the runtime client should set `prepare: false`
  automatically for pooled URLs (`src/infrastructure/db/client-options.ts`). If it still
  occurs, check that `DATABASE_URL` is classified as pooled and that no other client
  creates its own `postgres()` connection.
- **Migration hits the pooler**: set `DATABASE_URL_UNPOOLED` to the direct Neon URL.
- **`column ... does not exist` after deploy**: the code shipped before its expand
  migration, or the migration ran against a different database.
- **Audit says a migration is missing a phase**: add the marker and regenerate; do not
  bypass the checker.

### Legal version history (ISS-125)

Migration `0007_legal_documents.sql` is additive/expand. Its table/constraint
DDL and snapshot are generated by Drizzle; appended triggers enforce immutable
legal history (the schema DSL cannot represent triggers). A standalone
`CREATE TRIGGER ... BEFORE TRUNCATE ...` registers a guard and is not a truncate
operation. The scanner recognizes that narrow declaration, while tests verify
actual TRUNCATE commands, trailing statements and destructive function bodies
still require contract phase/annotation. Do not disable history guards in tests;
use rollback transactions for fixture cleanup.
