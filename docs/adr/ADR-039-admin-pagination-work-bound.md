# ADR-039: Bounded-offset admin pagination with measured browse indexes

- **Status**: Accepted (2026-12-08)
- **Issues**: #144 / ISS-217
- **Related**: ADR-029 (migration workflow), ADR-030 (documentation synchronization),
  [ISS-203 list inventory](../planning/ISS-203-LIST-INVENTORY.md) (PR #141 correctness fix)

## Context

PR #141 / CodeRabbit review noted that `pageNumber` accepted values through 1,000,000,
permitting `OFFSET 24,999,975` with `LIMIT 26`. A bounded result does not bound PostgreSQL
scan/sort/discard work. This was a verified code-level risk with no measurement behind it.

The measurement (2026-12-08, `scripts/bench/admin-pagination.ts`) ran
`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` on a disposable local PostgreSQL 16.16 database
(2 vCPU, 3.8 GB RAM) at scale 1,000,000 orders/jobs/bookings plus 250,000 users, products,
variants, contact messages and newsletter subscribers, at pages 1, 100, 1,000, 10,000,
40,000 and 1,000,000 for twelve representative browse queries:

|                                    | Baseline (schema indexes only)            | With the migration's indexes (final run) |
| ---------------------------------- | ----------------------------------------- | ---------------------------------------- |
| Plan shape                         | `Limit > Sort > Seq Scan`, external merge | `Limit > Index Only Scan` (all 72 plans) |
| Page 1 (orders)                    | 240.2 ms                                  | 0.1 ms                                   |
| Page 1,000 (offset 24,975)         | 35–310 ms across queries                  | 3.4–4.8 ms                               |
| Page 10,000 (offset 249,975)       | 33–419 ms                                 | 4.2–46.9 ms                              |
| Page 40,000 (offset 999,975)       | 37–826 ms                                 | 8.2–**150.0 ms** (worst case)            |
| Page 1,000,000 (offset 24,999,975) | 35–1,031 ms                               | 8.1–140.9 ms (table has 1M rows)         |

Two findings shaped the decision:

1. Baseline cost is dominated by sorting the entire matching set on **every** page — page 1
   pays it too. Deepening the offset does not materially change baseline cost; table growth
   does.
2. With the composite indexes, cost becomes **linear in rows skipped** (~0.15 ms per 1,000
   index entries on this hardware) and near-zero for shallow pages. Because the walk length
   is `offset + limit`, a hard page cap turns user-controlled page input into a
   table-size-independent bound on per-request work. The final run — benchmark candidates
   dropped, migration `drizzle/0011` applied to the same dataset — produced
   `Limit > Index Only Scan` for **all 72 plans**, with no sort node anywhere.

A candidate index on `products (product_type, is_archived, created_at, id)` still forced a
sort for type-filtered lists (25.5 ms at offset 24,975, external merge deeper). The
measured alternative `products (product_type, created_at, id)` provides the order directly
(equality prefix, archived as post-filter): no sort, 5.2/7.4 ms at 24,975/249,975. The
unindexed plain users list measured 112.9 ms on page 1; `users (created_at, id)` reduced it
to ≈0.0/4.2/48.6 ms at the three probe offsets.

## Decision

1. **Hard page bound.** `MAX_PAGE = 40_000` in
   `src/app/[locale]/admin/_pagination.tsx` (offset ≤ 999,975 at `PAGE_SIZE = 25`).
   `pageNumber` clamps valid-but-deeper input to `MAX_PAGE` so a deep link lands on the
   deepest allowed page with the cap notice visible; malformed input still returns page 1.
2. **Visible restriction, never silent.** When the current page is `MAX_PAGE` and the
   lookahead row proves more records exist, the shared footer renders a
   `role="status"` notice (`pagination-cap-*`, en + es-MX) instead of a Next link:
   deeper pages are refused out loud. Search/filter controls can reach older rows
   only when their predicates reduce the matching set; they are not a universal
   cap workaround. `/admin/contact` has status tabs but no within-status search,
   so a status bucket with over one million messages remains capped. Current
   paginated views without operator-controlled search/filter are `/admin/users`,
   `/admin/inventory`, `/admin/newsletter`, `/admin/jobs` (recent and failed),
   `/admin/deliverables` (generated and failed generations), `/admin/my-orders`,
   `/admin/my-sessions`, `/admin/my-calendar` exceptions, and
   `/admin/customers/[id]` histories. If any such scoped result needs rows beyond
   the cap, add a route-owned filter or cursor pagination before approaching the
   bound. This is an explicit list limitation, not silent data deletion; exports
   and KPIs are not truncated by the browse cap.
3. **Measured indexes ship as an additive expand migration** (`drizzle/0011_keen_proudstar.sql`,
   13 btree indexes): `orders (created_at, id)` and `(status, created_at, id)`;
   `products (created_at, id)` and `(product_type, created_at, id)`;
   `users (created_at, id)` and `(role, created_at, id)`; `jobs (created_at, id)` and
   `(status, created_at, id)`; `deliverables (created_at, id)`;
   `bookings (scheduled_start_at, id)`; `contact_messages (status, created_at, id)`;
   `newsletter_subscribers (created_at, id)`; `product_variants (sku, id)`. Each column
   set was chosen from an `EXPLAIN (ANALYZE, BUFFERS)` run against the 1M-row dataset;
   none is added on intuition.
4. **Agreed query-work budget.** A single admin browse request at any allowed page must
   stay ≤ **250 ms** of database execution on the measurement host (local PG 16.16,
   2 vCPU, 3.8 GB, scale 1M; measured worst case 150.0 ms at page 40,000, typical pages
   < 5 ms). The cap guarantees the index walk never exceeds ~1,000,000 entries, so the
   budget holds as the table grows. Raw plans and the exact commands are attached to
   #144; the workflow lives in `scripts/bench/README.md`.
5. **Ordering and route contracts are untouched.** Every browse query keeps
   `(created_at desc, id desc)` (or its route-specific equivalent) with the unique `id`
   tie-break, `PAGE_SIZE + 1` lookahead, independent pager keys, filters, locale, and
   route capability checks (AC-03/AC-04). Equal-sort-key rows are ordered by `id`;
   concurrent inserts shift offsets exactly as before this decision — offset pagination
   semantics, unchanged.

## Explicit limits

- **Literal substring search** (`ilike '%needle%'`) cannot use a btree index. Those
  queries scan the relation regardless of page; their cost is bounded by table size, not
  by page input, and the cap still bounds discard work. Trigram/full-text search is a
  separate decision.
- **Filter combinations without a supporting index** (for example archived-only product
  lists) may sort the matching subset; measured ≤34 ms at offset 249,975 locally, inside
  the budget.
- The budget is a **local measurement**, not a production latency or CI-parity claim
  (see `scripts/bench/README.md`). The benchmark's `idx_bench_*` candidates exist only in
  the disposable database; production receives the `idx_*` names from the migration.
- The browse cap is not a universal filter workaround: filters help only when their
  predicates reduce the matching set. The fixed-status `/admin/contact` tabs do not
  split rows within a status, and the unfiltered or fixed-scope lists named in Decision
  2 have no operator-controlled narrowing. Add route-owned search/filter or adopt the
  pre-agreed keyset/cursor pagination before a workload needs rows beyond the cap. The
  local benchmark used 250,000 users, so it did not reach this boundary.

## Alternatives considered

| Alternative                       | Why not                                                                                                                                                                                                         |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status quo (unbounded offset)     | Every page pays a full scan + disk sort (46–1,031 ms measured); page input and table growth both unbounded in cost                                                                                              |
| Keyset/cursor pagination          | Stronger bound (O(log N + 25) at any depth) but rewrites the `?page=N` URL contract across 15 routes / ~20 query sites and most of the pagination test suite; deferred until the cap notice appears in real use |
| `statement_timeout` as the policy | Turns slow pages into user-facing errors with no affordance; useful as a backstop, not as a paging design                                                                                                       |
| Silently dropping rows past a cap | Violates "browse lists must not silently truncate" (ISS-203 inventory) and AC-02                                                                                                                                |

## Consequences

- Deep links beyond `MAX_PAGE` land on page 40,000 with a visible notice instead of
  silently restarting at page 1; unit tests pin both behaviors.
- The migration is additive `CREATE INDEX` only (expand phase, ADR-029); index builds on
  large tables take write-lock time during deploy — review alongside the usual migration
  gates.
- Write paths pay for 13 extra btree entries per row on the listed tables; the measured
  read win (240 ms → ≈0 ms at page 1 for orders) justifies it for admin-scale writes.
- Revisit: if the cap notice shows up in real use, implement keyset/cursor for the
  affected lists rather than raising the cap.
