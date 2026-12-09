# Admin pagination benchmark

Reproducible deep-offset measurement for **ISS-217 / #144**. This is not part of CI and must never
run against a shared, development, or production database.

## Safety

`scripts/bench/admin-pagination.ts` refuses to run unless:

- `NODE_ENV` is not `production`;
- `BENCH_DATABASE_URL` points at `localhost` / `127.0.0.1` / `[::1]`;
- the database name contains `pagination_bench`.

`--seed` truncates only the benchmark tables in that dedicated database. The guard is a safety
rail, not a substitute for checking the URL yourself.

## Setup

```bash
createdb commerce_pagination_bench

# Migrations use DATABASE_URL. Point it at the dedicated database for this step.
DATABASE_URL=postgres://commerce:commerce@localhost:5433/commerce_pagination_bench \
  npm run db:migrate

export BENCH_DATABASE_URL=postgres://commerce:commerce@localhost:5433/commerce_pagination_bench
```

## Run

```bash
# Seed the default 1,000,000-row scale and measure the default pages.
npx tsx scripts/bench/admin-pagination.ts --seed --plans

# Machine-readable evidence for the issue.
npx tsx scripts/bench/admin-pagination.ts --plans --json > reports/iss-217-plans.json

# Measure the candidate indexes.
npx tsx scripts/bench/admin-pagination.ts --indexes --plans --json

# Remove the candidate indexes.
npx tsx scripts/bench/admin-pagination.ts --drop-indexes

# Clear only the benchmark tables.
npx tsx scripts/bench/admin-pagination.ts --cleanup
```

Useful options:

| Option                                   | Meaning                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| `--scale=N`                              | Base row count (default 1,000,000; max 5,000,000). Users/products/contact are `N/4`. |
| `--pages=1,100,1000,10000,40000,1000000` | Pages to measure.                                                                    |
| `--json`                                 | Emit JSON instead of the text table.                                                 |
| `--indexes` / `--drop-indexes`           | Create/drop the candidate composite indexes.                                         |

## What it measures

For each representative list it runs:

```sql
explain (analyze, buffers, format json)
  <the list query> limit 26 offset (page - 1) * 25
```

and records execution time, shared hit/read blocks, actual rows, plan node types, and the sort method.
The query set covers orders (plain, status-filtered, joined), products (plain, type-filtered),
customers, failed jobs, deliverables, bookings, open contact messages, newsletter, and inventory.

The benchmark uses `select id`, not the full render query, so it isolates the pagination/scan cost.
Nested relations and full row projection must be measured separately when the policy is chosen.

## Evidence handling

- Paste the compact results table (or a summarized JSON diff) into #144.
- Record the PostgreSQL version, host CPU/RAM, scale, exact commands, and whether candidate indexes
  were present.
- Keep large generated datasets and raw plans outside Git unless a compact evidence file is
  explicitly required.
- These results do not establish production latency or CI parity.

---

# Storefront catalog benchmark

Reproducible browse-query measurement for **ISS-190 / #176**. Not part of CI, never run against a
shared, development or production database.

`scripts/bench/storefront-catalog.ts` refuses to run unless `NODE_ENV` is not `production`,
`BENCH_DATABASE_URL` points at loopback, and the database name contains `catalog_bench`. `--seed`
deletes and re-creates only prefixed `bench-` catalog rows in that database.

```bash
# One-time: a dedicated database with the real schema.
# `db:migrate` resolves its URL as DATABASE_URL_UNPOOLED > DIRECT_DATABASE_URL >
# POSTGRES_URL_NON_POOLING > DATABASE_URL (src/infrastructure/db/urls.ts), so a
# shell that already exports one of those would migrate *that* database. Bind
# every alias to the benchmark database for this one command.
BENCH=postgres://commerce:commerce@localhost:5433/commerce_catalog_bench
# `createdb` reads libpq defaults (PGHOST/PGPORT/PGUSER), not BENCH, so pass the
# endpoint explicitly or it creates the database on a different cluster.
createdb -h localhost -p 5433 -U commerce commerce_catalog_bench
env DATABASE_URL="$BENCH" DATABASE_URL_UNPOOLED="$BENCH" DIRECT_DATABASE_URL="$BENCH" \
  POSTGRES_URL_NON_POOLING="$BENCH" npm run db:migrate

export BENCH_DATABASE_URL=postgres://commerce:commerce@localhost:5433/commerce_catalog_bench

# Seed 10,000 products (20,000 variants), then measure.
npx tsx scripts/bench/storefront-catalog.ts --seed --scale=10000
npx tsx scripts/bench/storefront-catalog.ts --count --plans
npx tsx scripts/bench/storefront-catalog.ts --count --plans --json > reports/iss-190/benchmark-10k.json
```

| Option                         | Meaning                                                                                                                                                                                             |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--seed`                       | Replace the prefixed `bench-` catalog rows and generate products/variants/inventory.                                                                                                                |
| `--count`                      | Run the **shipped** module (`loadCatalogPage`, `loadFeaturedProducts`) through a `debug` client and print statement counts.                                                                         |
| `--plans`                      | `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` for page 1, the deepest real page, `price-asc`, `inStock=1`, a category filter, and a search. Includes the pre-fix single-stage deep page for comparison. |
| `--indexes` / `--drop-indexes` | Create/drop the three candidate indexes so a change can be measured, not assumed.                                                                                                                   |
| `--scale=N`                    | Product count (default 10,000; max 100,000).                                                                                                                                                        |
| `--cleanup`                    | Delete the prefixed bench rows.                                                                                                                                                                     |
| `--json`                       | Emit one compact JSON evidence object.                                                                                                                                                              |

Reported statement counts exclude the driver's one-time `pg_catalog.pg_type` introspection, which is
constant per connection and not a query this code issues.

**What it found (2026-12-09, PostgreSQL 19.0, 10,000 products):** page 1 0.6 ms, deepest real page
(396) 3.7 ms, `price-asc` 34.0 ms, `inStock=1` 0.6 ms, category 0.6 ms, search 0.6 ms — all inside
the 250 ms budget. The single-stage lateral shape the plan proposed measured 64.8 ms on the same deep
page, which is why the shipped query picks page ids first and projects the display variant second.

Every case — the default pages included — is measured with the shipped two-stage shape, joins
`categories` the way the module does, and selects the same columns (description, currency,
compare-at price, stock). A narrower projection reads a plan the route never runs. The search case
uses the module's own `searchPattern()` escaping rather than a hand-written `ilike` literal, and the
deep page is the last one that actually holds rows, taken from the live visible count.

These are local numbers, not production latency.
