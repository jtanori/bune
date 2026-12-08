# ISS-144 — PostgreSQL 19 exploratory offset benchmark

- **Initial UI-route primary isolated run:** 2026-12-08 04:56:55 UTC
- **Admin API supplemental isolated run:** 2026-12-08 06:33:45 UTC
- **Status:** exploratory pre-policy baseline only; not PostgreSQL 16/CI evidence
- **Source application commit:** `8f83de44ee79fbbc528ed08105d689078b587e0d` (merged PR #143)
- **Pinned planning draft reviewed:** `docs/planning/issues/ISS-217-admin-pagination-deep-offset.md` at `7169955`

## Decision and limits

This run characterizes existing offset query work. It does **not** choose a pagination policy, set a final performance budget, change application behavior, or add indexes. Results do not establish a production profile or PostgreSQL 16/CI parity.

### Owner direction recorded after the initial UI-route run

- Defer agreement on a query-work/latency budget until PostgreSQL 16 evidence is available. The plan's draft cursor/search budgets (p95 <100 ms / <300 ms) remain proposals and must not be treated as approved targets.
- For the UI, use cursor-based next/previous navigation with a displayed ordinal; do not make the ordinal an SQL offset. This is UX direction for a later implementation, not approval to implement it before target-version evidence and a budget.
- Include the admin API offset endpoints in #144: `GET /api/v1/admin/products`, `/orders`, and `/sessions`. Their separate PostgreSQL 19 exploratory results follow in this report.
- If substring search cannot meet a subsequently agreed budget, consider an explicit, visible search restriction; do not silently truncate or change search results.

The GitHub issue-comment attempt returned HTTP 403 (`Resource not accessible by integration`). The decision and evidence are recorded in this checked-out report; no issue state or code policy was changed.

All benchmark runs used generated disposable data. No production, shared, or developer database was contacted. Each benchmark database was created by this investigation after verifying the loopback server identity. It is named `iss144_bench`, owned by the local superuser `commerce`, and listens only on `127.0.0.1:5543`. No `.env.local` was created or modified.

## Environment

- Linux `e2b.local`, kernel `6.1.158+`, x86_64; Intel Xeon Processor @ 2.60 GHz; 2 vCPU, 3.8 GiB RAM, no swap. The filesystem was 21 GiB total, with 16 GiB available after seeding. The database occupied 2,067 MB.
- Embedded package: `@embedded-postgres/linux-x64@19.0.0-beta.20`; server reports `PostgreSQL 19.0` (`server_version_num=190000`), compiled with GCC 7.5.0. This is a PostgreSQL 19 beta-package result, not PG16 evidence.
- Node `v22.22.3`; one PostgreSQL client connection; one query at a time. Primary-rerun settings: `shared_buffers=128MB`, `work_mem=4MB`, `effective_cache_size=4GB`, `max_parallel_workers_per_gather=2`, `jit=off`, `track_io_timing=on`, `max_wal_size=4GB`, `checkpoint_timeout=30min`; `statement_timeout=5min` for measurement. No application server or concurrent benchmark traffic was running.
- The primary run used `EXPLAIN (ANALYZE, BUFFERS, SETTINGS, FORMAT JSON)` with one warm-up and three recorded runs per page window; values below are median PostgreSQL execution times, not request latency or p95. Windows were pages 1, 100, 1,000, 10,000, 40,000, 50%-depth, 90%-depth, last, beyond-last, and the maximum accepted page 1,000,000, with duplicate page numbers de-duplicated per result cardinality. `PAGE_SIZE=25`, lookahead `LIMIT 26`; maximum offset was 24,999,975. The 1,000,000 page was valid input but empty for every seeded query.
- An initial full run immediately after seeding used default WAL/checkpoint settings; server logs show a seed-triggered checkpoint running from 04:24:56 to 04:26:49 UTC during that benchmark. Those values are retained only as a cross-check, not used in the table. The primary run followed a clean server restart, a forced checkpoint, and a reset of the dedicated cluster's checkpointer counters. After the primary run, `pg_stat_checkpointer` remained at `num_timed=0`, `num_requested=1`, `num_done=1` (only the pre-run forced checkpoint); no timed/automatic checkpoint overlapped the primary measurements.
- The benchmark process ran serially. Warm-up and count queries make the sample cache-warm/partially-warm; this was not a controlled cold-cache run. `EXPLAIN ANALYZE` timings exclude app/HTTP/rendering work. One warm-up plus three medians are not enough to infer production p95.

## Synthetic data and exact commands

All generated IDs and timestamps are deterministic. There are repeated `created_at` / scheduled-time keys so the route's `id` tie-breakers are exercised. Dates span deterministic two-hour buckets across roughly two years. Every table was analyzed after seeding; no `VACUUM` was needed for the freshly inserted data.

| Table | Rows | Distribution notes |
|---|---:|---|
| `products` | 1,000,000 | One category; product type cycles across four values; 5% archived; 1% title/slug contain `needle`. |
| `product_variants` | 1,000,000 | One per product. |
| `inventory_levels` | 1,000,000 | One per variant. |
| `orders` | 1,000,000 | Four statuses evenly distributed; 10% assigned to one hot customer; 1% order numbers contain `needle`; FK to 1,000 synthetic users. |
| `jobs` | 1,000,000 | Deterministic queue/status mix; 5% failed, about 7,142 in the `deliverables` + `failed` combination. |
| `deliverables` | 1,000,000 | One per order; 10% assigned to the hot customer. |
| `bookings` | 100,000 | All assigned to the hot customer and one synthetic collaborator; 2/3 `confirmed`; deterministic scheduled dates. |
| `users` | 1,000 | 999 customer-role users and one collaborator; all synthetic. |
| `categories` | 1 | Synthetic category. |

The large row counts and the hot-customer distribution are **test assumptions**, not a claim about production. Product/order substring search uses the route-shaped `ILIKE '%needle%'` predicate with a deterministic 1% match rate; no `pg_trgm` index was installed. Existing schema indexes only were present.

The benchmark script is `scripts/benchmarks/iss144-admin-pagination.ts`. **Run these commands only in a private disposable sandbox you control, never on a shared host.** The cluster uses trust authentication and a superuser; loopback binding does not prevent other local processes from accessing it. Do not use the app's `DATABASE_URL` or `.env.local`.

Start this block from the repository root. It remembers that path, installs the temporary PostgreSQL package under `/tmp`, then returns to the checkout before repository commands:

```sh
set -e
REPO_ROOT="$(git rev-parse --show-toplevel)"
mkdir -p /tmp/iss144-pg19
cd /tmp/iss144-pg19
npm init -y
npm install --no-audit --no-fund @embedded-postgres/linux-x64@19.0.0-beta.20
PGBIN=/tmp/iss144-pg19/node_modules/@embedded-postgres/linux-x64/native/bin
"$PGBIN/initdb" -D /tmp/iss144-pg19/data -U commerce --auth=trust --no-locale --encoding=UTF8
cd "$REPO_ROOT"
```

For initial database creation, migration, and seed, start the newly initialized server in the background with its defaults. `set -e` stops the remaining commands if startup fails:

```sh
set -e
PGBIN=/tmp/iss144-pg19/node_modules/@embedded-postgres/linux-x64/native/bin
"$PGBIN/pg_ctl" -D /tmp/iss144-pg19/data -l /tmp/iss144-pg19/server.log \
  -o "-p 5543 -h 127.0.0.1 -k /tmp/iss144-pg19" -w start
```

The benchmark database was created only after verifying PostgreSQL 19 and the disposable server identity, then checking that the dedicated name did not already exist:

```sh
set -e
cd "$(git rev-parse --show-toplevel)"
node - <<'NODE'
const postgres = require('postgres');
(async () => {
  const sql = postgres('postgres://commerce@127.0.0.1:5543/postgres', { max: 1 });
  try {
    const [server] = await sql`SELECT current_database() AS db, version(),
      current_setting('data_directory') AS data_directory,
      inet_server_addr() = '127.0.0.1'::inet AS loopback,
      inet_server_port() AS port`;
    if (
      server?.db !== 'postgres' ||
      !server.version.includes('PostgreSQL 19.0') ||
      server.data_directory !== '/tmp/iss144-pg19/data' ||
      !server.loopback ||
      server.port !== 5543
    ) {
      throw new Error('Unexpected PostgreSQL cluster; refusing database creation');
    }
    const existing = await sql`SELECT 1 FROM pg_database WHERE datname = 'iss144_bench'`;
    if (existing.length) throw new Error('Refusing to reuse an existing benchmark database');
    await sql.unsafe('CREATE DATABASE iss144_bench');
    console.log('Created iss144_bench in the verified /tmp/iss144-pg19/data cluster');
  } finally {
    await sql.end();
  }
})().catch((error) => { console.error(error); process.exit(1); });
NODE
```

The current repository migrations were applied only to it:

```sh
set -e
cd "$(git rev-parse --show-toplevel)"
DATABASE_URL='postgres://commerce@127.0.0.1:5543/iss144_bench' \
DATABASE_URL_UNPOOLED='postgres://commerce@127.0.0.1:5543/iss144_bench' \
npm run db:migrate

ISS144_BENCHMARK_URL='postgres://commerce@127.0.0.1:5543/iss144_bench' \
ISS144_ROWS=1000000 \
ISS144_SOURCE_SHA=8f83de44ee79fbbc528ed08105d689078b587e0d \
npx tsx scripts/benchmarks/iss144-admin-pagination.ts --seed

# Stop the seed server cleanly, then restart the same owned data directory with
# settings that prevent an automatic checkpoint from overlapping measurement.
set -e
PGBIN=/tmp/iss144-pg19/node_modules/@embedded-postgres/linux-x64/native/bin
"$PGBIN/pg_ctl" -D /tmp/iss144-pg19/data stop -m fast -w
"$PGBIN/pg_ctl" -D /tmp/iss144-pg19/data -l /tmp/iss144-pg19/server.log \
  -o "-p 5543 -h 127.0.0.1 -k /tmp/iss144-pg19 -c max_wal_size=4GB -c checkpoint_timeout=30min -c jit=off" \
  -w start

# Verify the target, reset only this disposable cluster's checkpointer counters,
# and force one completed checkpoint before measuring.
set -e
node - <<'NODE'
const postgres = require('postgres');
(async () => {
  const sql = postgres('postgres://commerce@127.0.0.1:5543/iss144_bench', { max: 1 });
  try {
    const [server] = await sql`SELECT current_database() AS db, version(),
      current_setting('data_directory') AS data_directory,
      inet_server_addr() = '127.0.0.1'::inet AS loopback,
      inet_server_port() AS port`;
    if (
      server?.db !== 'iss144_bench' ||
      !server.version.includes('PostgreSQL 19.0') ||
      server.data_directory !== '/tmp/iss144-pg19/data' ||
      !server.loopback ||
      server.port !== 5543
    ) {
      throw new Error('Unexpected PostgreSQL cluster; refusing checkpointer reset');
    }
    await sql`SELECT pg_stat_reset_shared('checkpointer')`;
    await sql`CHECKPOINT`;
    console.log(JSON.stringify(await sql`SELECT * FROM pg_stat_checkpointer`));
  } finally { await sql.end(); }
})().catch((error) => { console.error(error); process.exit(1); });
NODE

ISS144_BENCHMARK_URL='postgres://commerce@127.0.0.1:5543/iss144_bench' \
ISS144_ROWS=1000000 ISS144_RUNS=3 \
ISS144_SOURCE_SHA=8f83de44ee79fbbc528ed08105d689078b587e0d \
ISS144_OUTPUT_PATH=/tmp/iss144-admin-pagination-pg19-isolated.json \
npx tsx scripts/benchmarks/iss144-admin-pagination.ts --measure
```

The script refuses any benchmark URL other than `commerce@127.0.0.1:5543/iss144_bench`, deliberately ignores `DATABASE_URL`, and verifies the database, PostgreSQL version, loopback port, and canonical `PGDATA` directory (default `/tmp/iss144-pg19/data`; override with `ISS144_PGDATA`). It refuses to seed non-empty tables and rejects row counts below 1,000,000 because the fixed 100,000-booking fixture references orders through row 1,000,000. Before writing results, both measurement modes resolve the Git worktree root and destination directory, reject destinations inside the worktree, and reject output-file symlinks. The earlier UI run's 7.2 MiB raw-plan file and checkpoint-overlapped first-run file were temporary and are not present in the current continuation workspace; the preceding UI results and caveats are preserved in this report, but its full per-run EXPLAIN JSON cannot be re-opened here.

## Route-query coverage and results

The initial UI query shapes follow the current route projections, joins, filters, orderings and page offsets: products with nested variants/inventory, orders with customer-email join, jobs' recent/failed pagers, deliverables and failed-generation-job pagers, the sessions collaborator/status filter, and the three independent customer-history pagers. The jobs queue/status summary was measured separately because it is a full grouped query, not a pager. Product/order search and status filters are separate cases. The admin API offsets were outside the pinned plan's initial UI-route sample; the owner subsequently expanded #144 to include products, orders, and sessions APIs. Those supplemental PostgreSQL 19 shapes are measured and reported below.

The tables below report `EXPLAIN ANALYZE` execution-time medians only. SQL plans do not include authentication/authorization, HTTP, JSON projection/serialization, client rendering, or full request p95. All reported results are PostgreSQL 19 exploratory evidence, not a decision against a future PostgreSQL 16 budget.

Times are medians in milliseconds for page 1 / the page nearest 90% of matching rows / the maximum accepted page 1,000,000 (which returned zero rows). The last column describes the representative maximum-page plan; full plans are in the raw JSON.

| Query shape | Matching rows | Page 1 | 90%-deep | Max accepted page | Maximum-page plan/work shape |
|---|---:|---:|---:|---:|---|
| Products, no filter, nested variant + inventory projection | 1,000,000 | 1,360.002 | 24,649.133 | 26,648.396 | Product sequential scan + external merge sort; nested variant/inventory index subqueries ran 1,000,000 times. |
| Products, `digital` + not archived | 200,000 | 409.098 | 5,101.878 | 5,205.829 | Sequential scan/filter; about 800,001 filtered rows across plan loops; external merge sort and relation lookups for matched products. |
| Products, 1% substring search | 10,000 | 564.976 | 805.266 | 809.480 | Sequential scan of products; about 990,000 rejected rows across plan loops; in-memory quicksort. |
| Orders, no filter | 1,000,000 | 381.721 | 1,071.847 | 1,126.170 | Sequential scans of orders/users and external merge sort at deep offsets. |
| Orders, `paid` | 250,000 | 171.106 | 324.516 | 314.978 | Sequential scan/filter; about 750,000 rejected rows across plan loops; external merge sort. |
| Orders, 1% substring search | 10,000 | 406.603 | 421.110 | 435.869 | Sequential scans of orders/users, about 990,000 rejected rows across plan loops; in-memory quicksort. |
| Jobs, recent pager | 1,000,000 | 159.467 | 717.472 | 779.763 | Sequential scan; external merge sort at deep offsets. |
| Jobs, failed pager | 50,000 | 88.506 | 124.680 | 112.622 | Bitmap scan using `(queue, status)` index; external merge sort at deep offsets. |
| Generated deliverables + order join | 1,000,000 | 846.404 | 1,783.455 | 1,764.141 | Sequential scans of deliverables/orders and external merge sort. |
| Failed deliverable-generation jobs | 7,142 | 8.748 | 9.730 | 10.137 | Bitmap scan on `(queue, status)` index; in-memory quicksort. |
| Sessions, collaborator + `confirmed` filter | 66,667 | 0.105 | 104.744 | 122.993 | Backward scan via `(collaborator_id, scheduled_start_at)` plus incremental sort for the `id` tie-break; about 33,333 rows rejected by status. |
| Customer order history (hot customer) | 100,000 | 124.678 | 201.323 | 194.211 | Bitmap scan via `orders.user_id`, then external merge sort. |
| Customer session history (user OR email) | 100,000 | 32.238 | 90.664 | 94.602 | Sequential scan of bookings and external merge sort. |
| Customer deliverables history (hot customer) | 100,000 | 168.758 | 226.360 | 258.514 | Bitmap scan via `deliverables.user_id`, then external merge sort. |
| Jobs queue-health grouped summary (not paginated) | 7 groups | — | — | — | Median execution 106.368 ms; index-only scan of `(queue, status)` then aggregate. |

### Main observations (not policy decisions)

1. The current query shapes do not have composite ordering indexes for the primary products/orders/jobs/deliverables lists. Most unfiltered deep windows scan the base relation and sort; `LIMIT 26` does not avoid this work. The products relation projection has an additional cost: the plan executed variant/inventory subqueries for close to every product reached by the offset, producing 26.65 s at the accepted maximum-page value in this environment.
2. The worst measured maximum-page cases in the isolated run were products (26.648 s), products filtered by type/archive (5.206 s), generated deliverables (1.764 s), orders (1.126 s), and jobs recent (0.780 s). These are medians of three runs on this host, not p95s or an approved budget comparison. The checkpoint-free rerun preserved the same overall pattern as the first exploratory run; that first run is excluded from the table because of checkpoint overlap.
3. Search scans were nearly flat across page depth here because only 1% matched, but they still visited/rejected about 990,000 rows for product/order search. This is evidence of scan work, not evidence that a proposed search budget is met. No trigram index or PostgreSQL 16 comparison was run.
4. Independent pager behavior differs by filter and existing indexes: failed generation jobs were selective and fast; the general failed-jobs pager still sorted its 50,000 matches; customer-history queries used child indexes in some cases but sorted 100,000 rows; session collaborator scope used its ordered index for the scheduled-time prefix, then PostgreSQL performed an incremental sort for the `id` tie-break while filtering status rows.
5. PostgreSQL 19 selected `(queue,status)` for the status-only jobs query. Planner/index behavior may differ on PostgreSQL 16; do not extrapolate this plan to the target runtime.
6. Median timings are not strictly monotonic with depth (for example, generated deliverables' maximum-page median is lower than its 90%-deep median). Cold-cache behavior, app/request time, concurrency, write amplification, and production cardinalities were not measured.

## Admin API offset endpoints — supplemental PG19 run

The owner expanded #144 beyond the pinned plan's initial UI-route sample. This follow-up covers staff/admin SQL paths for `GET /api/v1/admin/products`, `/orders`, and `/sessions`; it does not change the route or policy. Unlike the UI pager, these endpoints default to `limit=50` and allow `limit=200`; the measured SQL uses the maximum limit (200) as a heavier page-size case. The route schemas accept an integer `offset` with no explicit upper bound. `Number.MAX_SAFE_INTEGER` was parsed successfully for the product and session query schemas and was also bound as the offset in each measured SQL shape. This is a tested large-offset sentinel, not a claim that it is the largest value the route could parse.

One warm-up and three recorded serial runs were measured per query window using `EXPLAIN (ANALYZE, BUFFERS, SETTINGS, FORMAT JSON)`. Windows include first, page-100-equivalent, page-1,000-equivalent, 90%-deep, last, beyond-last, the UI's maximum-offset equivalent (24,999,975), and `Number.MAX_SAFE_INTEGER`. Matching-row counts were gathered to place windows, but count-query work was not timed or included. Values below are medians in milliseconds of PostgreSQL execution only, not endpoint/HTTP latency or p95. In the final column the Number.MAX_SAFE_INTEGER offset returned zero rows.

| API SQL shape | Matching rows | First (ms) | 90%-deep (ms) | Last (ms) | `Number.MAX_SAFE_INTEGER` offset (ms) |
|---|---:|---:|---:|---:|---:|
| Products, default active list with category + active variants/inventory + ordered images | 950,000 | 3.529 | 12,400.396 | 13,562.547 | 13,941.725 |
| Products, `productType=digital`, default excludes archived | 200,000 | 4.477 | 3,145.233 | 3,608.296 | 3,557.373 |
| Products, `search=needle&includeArchived=true` (1% match) | 10,000 | 28.760 | 1,109.691 | 1,179.971 | 1,189.415 |
| Orders, staff branch, no filter | 1,000,000 | 322.257 | 930.423 | 940.064 | 942.639 |
| Orders, staff branch, `status=paid` | 250,000 | 174.178 | 296.429 | 291.794 | 277.751 |
| Orders, staff branch, `search=needle` (order number / guest email, 1% match) | 10,000 | 240.074 | 262.737 | 249.544 | 243.581 |
| Sessions, admin API, no filters (the API has no `when` parameter; all dates/statuses) | 100,000 | 30.871 | 86.642 | 89.568 | 90.735 |
| Sessions, admin branch, collaborator + `confirmed` | 66,667 | 0.341 | 47.259 | 56.915 | 52.315 |
| Sessions, admin branch, date range | 12,463 | 9.222 | 11.711 | 12.038 | 11.478 |

The collaborator branches use different work from the staff/admin pagers. Their separately measured base SQL loads all assigned orders or sessions before JavaScript filtering/slicing. At 100,000 rows, `api.orders.collaborator.base_load` measured **211.825 ms** and `api.sessions.collaborator.base_load` **104.348 ms**. These are not full collaborator endpoint timings: `getAssignedOrdersForCollaborator` then issues per-order item and address queries sequentially, and the disposable extension has **zero** `order_items` and **zero** `order_addresses`; HTTP, response projection and JavaScript work were not measured. The sessions route similarly filters status in JavaScript and ignores its query's limit/offset on the collaborator branch.

### API query/data limitations and interpretation

- `products` uses no explicit `ORDER BY` in `catalogService.listProducts`; the staff orders SQL orders by `created_at DESC` only; admin sessions order by `scheduled_start_at DESC` only. Those APIs do not define tie-breakers for equal keys, so these SQL timings do not establish stable page membership. The collaborator base queries have their own explicit `id` tie-breakers. No ordering or pagination behavior was changed.
- Product search and order search still inspect the synthetic million-row base relation at deep offsets; the 1% order search's measured max-safe-offset plan removed about 990,000 non-matching rows. The product API relation projection also ran variant/inventory and image lookups for each matching product encountered before/through the offset: about 950,000 product rows at the tested beyond-end offset for the default listing. The max-safe-offset median was about 13.94 seconds even though it returned no rows.
- The admin-orders plans used parallel sequential scans and external merge sorting for broad/status filters. Admin sessions' all-record query also used a parallel sequential scan and external merge sort. The collaborator+status sessions plan used the collaborator/start index and filtered about 33,333 rows by status. These are PostgreSQL 19 planner choices, not PostgreSQL 16 predictions or index recommendations.
- No API HTTP request, auth/capability check, N+1 collaborator detail work, serialization, concurrency, cold-cache behavior, or production cardinality was measured. A `Number.MAX_SAFE_INTEGER` database scan returning no rows does not imply the endpoint is responsive or that an offset policy should change.

### Supplemental-run environment, seed extension, and artifacts

The follow-up used the same PostgreSQL 19.0.0-beta.20 package, Node `v22.22.3`, x86_64 sandbox class (2 vCPU, 3.8 GiB RAM, no swap), one client/query at a time, and measurement settings listed above. This follow-up's database occupied about **2,307 MB** after the API-only extension. It had `shared_buffers=128MB`, `work_mem=4MB`, `effective_cache_size=4GB`, `max_parallel_workers_per_gather=2`, `jit=off`, `track_io_timing=on`, `max_wal_size=4GB`, `checkpoint_timeout=30min`, and `statement_timeout=5min`. The checkpointer counters were reset and one forced checkpoint completed before measurement; after measurement `pg_stat_checkpointer` still showed `num_timed=0`, `num_requested=1`, `num_done=1`, with no other database sessions active. No automatic/timed checkpoint overlapped this API run.

The API follow-up required one additional reproducibility step: the earlier `/tmp/iss144-pg19` directory and raw UI plan files were not present in the continuation workspace. Rather than modify an existing database, a fresh disposable loopback-only PostgreSQL 19 cluster was initialized and seeded deterministically from the checked-in script, then extended with one synthetic image per product and 100,000 collaborator assignments. This is a separate physical cluster from the earlier UI primary run, using the same seed assumptions; the report preserves the earlier UI measurements, but its original full EXPLAIN JSON is no longer available here. The extension command, after the base `--seed`, is:

```sh
set -e
cd "$(git rev-parse --show-toplevel)"
ISS144_BENCHMARK_URL='postgres://commerce@127.0.0.1:5543/iss144_bench' \
ISS144_ROWS=1000000 \
npx tsx scripts/benchmarks/iss144-admin-pagination.ts --seed-api
```

After stopping/restarting that server with the measurement settings and resetting/forcing the checkpointer as in the UI procedure above, the supplemental run was:

```sh
set -e
cd "$(git rev-parse --show-toplevel)"
ISS144_BENCHMARK_URL='postgres://commerce@127.0.0.1:5543/iss144_bench' \
ISS144_ROWS=1000000 ISS144_RUNS=3 \
ISS144_SOURCE_SHA=8f83de44ee79fbbc528ed08105d689078b587e0d \
ISS144_OUTPUT_PATH=/tmp/iss144-admin-pagination-pg19-api-isolated.json \
npx tsx scripts/benchmarks/iss144-admin-pagination.ts --measure-api
```

The 4.9 MB raw API JSON is at `/tmp/iss144-admin-pagination-pg19-api-isolated.json` in the current sandbox and remains outside Git; it holds all 9 API query shapes, offsets, recorded runs, buffers and full plans. The initial UI-run raw JSON was temporary and is no longer present in this continuation workspace; its result summaries above remain in this report.

## Verification / remaining work

- The earlier isolated UI run covered 14 paginated query shapes plus the grouped queue summary. The supplemental run extended the deterministic seed with 1,000,000 synthetic product images and 100,000 collaborator-assigned orders, then measured all 9 staff/admin API offset shapes and both collaborator base-load queries. API row counts matched the expected seed, and `ANALYZE` was run on the extended tables.
- Final checks after the API script/report changes passed: `npm run test:unit` (93 files / 1,271 tests), `npm run typecheck`, `npm run lint` (Next.js `next lint` deprecation notice only), `npm run catalog:check`, and whitespace/diff checks. Existing non-fatal React test warnings remain (`invalid` non-boolean DOM prop and submit-only `formAction`). This does not satisfy the issue's full CI, PostgreSQL 16, integration, build, or browser gates.
- `npm run setup` remains blocked at the Docker preflight in this sandbox; it did not create `.env.local`. Standard local services are unavailable. `npm run verify` remains intentionally unrun because it truncates tracked `reports/FINAL_RELEASE_REPORT.md`. The supplemental PostgreSQL process was stopped cleanly; the new disposable data directory and API raw plan remain under `/tmp`. The earlier UI run's raw JSON was not present in the continuation workspace and is not available here.
- No index, migration, route, authorization, collaborator-field, pager, locale, or pagination-policy change was made. No issue performance budget was agreed or declared satisfied. AC-01 remains partial; AC-02–AC-05 and standard CI/PostgreSQL 16 evidence remain outstanding. The GitHub issue remains open; owner review is required before selecting UX/policy or treating the plan's proposed 100/300 ms targets as the budget.
