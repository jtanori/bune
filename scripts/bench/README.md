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

| Option | Meaning |
|---|---|
| `--scale=N` | Base row count (default 1,000,000; max 5,000,000). Users/products/contact are `N/4`. |
| `--pages=1,100,1000,10000,40000,1000000` | Pages to measure. |
| `--json` | Emit JSON instead of the text table. |
| `--indexes` / `--drop-indexes` | Create/drop the candidate composite indexes. |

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
