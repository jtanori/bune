# ISS-190 / #176 — Storefront rendering, joined reads, and catalog pagination

- **Issue:** [#176](https://github.com/jtanori/com/issues/176)
- **Status:** Planned — ready for implementation
- **Scope owner:** storefront browsing (`home`, `catalog`, `PDP`)
- **Related:** ISS-162 / #83 (CDN and tag invalidation), ISS-191 (media), ISS-192 (active variants, price ranges, facet UI), ISS-193 (cart/checkout)
- **Record:** GitHub #176 is the system of record (ADR-037). This file is implementation scratch while the issue is open.

## 1. Recommendation

Treat #176 as four separable outcomes, in this order:

1. **Measure first** (`SR-AC-01`) and correct the F-C01 premise before touching rendering exports.
2. **Replace N+1 reads** on home, catalog, and PDP with constant-statement join/lateral reads.
3. **Move catalog filtering, sorting, counting, and pagination into SQL**, with a bounded page window.
4. **Prove it** with statement-count tests, a 10k-seed benchmark, pagination E2E, and a no-redeploy E2E.

Do **not** add `revalidate`. The current shell is request-time dynamic; a timer would be
inert. ISS-162 / #83 owns CDN headers and `revalidateTag`; #176 owns the rendering decision
and the query shape.

## 2. Decisions to lock before implementation

| #   | Question            | Recommended answer                                                                                                                                                                                                                                                   |
| --- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Rendering strategy  | Record that all three routes are already dynamic. Add explicit `export const dynamic = "force-dynamic"` with a comment explaining the cookie/header reason. Defer a cacheable-shell split to a future ADR. Tell #83 its timer criterion is not reachable until then. |
| 2   | `featured` ordering | Define `featured` as **newest-first** (`createdAt DESC, id DESC`), and accept `newest` as an alias. No new column, no merchandising data model. This uses the existing `idx_products_created_id`.                                                                    |
| 3   | Page size           | **24** (3/4-column grid). Keep the ADR-039 depth bound: `STOREFRONT_MAX_PAGE = 40_000`.                                                                                                                                                                              |
| 4   | Search scope        | Keep **title + description only**, case-insensitive, wildcard-escaped. SKU/category search stays in ISS-192.                                                                                                                                                         |

One additional decision the issue leaves ambiguous:

- **Catalog display variant:** use the first variant ordered by
  `is_active DESC, created_at ASC, id ASC`. This prefers an active variant when one exists,
  but still shows a product whose variants are all inactive (with that variant's price/stock)
  rather than dropping it or showing `0`. PDP keeps **all** variants and does not filter
  inactive ones — that remains ISS-192 per `SR-AC-03`.

If strict parity with today's `variants[0]` is required, the only change is removing the
`is_active DESC` ordering term.

## 3. Phase 0 — Baseline and `SR-AC-01` gate

### Baseline

- `npm run doctor`
- `npm run typecheck && npm run lint && npm run test:unit`
- Focused integration/E2E baseline: `tests/integration/catalog.test.ts`,
  `tests/e2e/storefront.spec.ts`, `tests/e2e/catalog-sale-attributes.spec.ts`,
  `tests/e2e/seo-metadata.spec.ts`
- Record existing failures/limits in `docs/planning/BASELINE.md` before changing code.
- Serialize `verify.sh` per `AGENTS.md` (Docker ports + Playwright server are shared).

### Rendering measurement (before code)

Capture for `/en`, `/en/catalog`, `/en/products/<slug>`:

- `npm run build` route classification (`○` static vs `ƒ` dynamic).
- A production server (`npm run start`) plus response headers from `curl -sI`:
  `cache-control`, `x-nextjs-cache` if present, and any CDN cache header if proxied.

Expected: all three are dynamic because `src/app/[locale]/layout.tsx` reads `cookies()`,
catalog reads `searchParams`, and catalog/PDP read `headers()` for the nonce. Record the
actual result in a comment on #176 and, if dynamic, state explicitly that `revalidate`
cannot take effect. Update #83 with the measured result.

If measurement unexpectedly shows static rendering, stop and re-plan the rendering half
before implementing the query work.

## 4. Phase 1 — Shared bounded-page helpers

Extract the generic parts of `src/app/[locale]/admin/_pagination.tsx` into
`src/lib/pagination.ts`:

- `MAX_PAGE`
- `pageNumber(value)` — malformed/unsafe/repeated → 1; valid beyond cap → clamp to `MAX_PAGE`
- `searchPattern(value)` — escape `%`, `_`, `\`
- `pageHref(path, query, page, key)`

Then make `admin/_pagination.tsx` re-export those symbols so every admin call site and
`tests/unit/admin-list-pagination.test.tsx` stay unchanged. This avoids a second
implementation of the same policy; only the footer remains admin-specific.

Storefront-owned values live in the catalog route:

- `STOREFRONT_PAGE_SIZE = 24`
- `STOREFRONT_MAX_PAGE = 40_000`
- `catalogPageHref(filters, page)` — preserves `q`, `category`, `type`, `inStock`, `sort`,
  and every `attr_*`; omits `page=1`.

No new UI component. Reuse `Button` + `Link`, matching the admin footer's `nav` /
`rel="prev|next"` / cap-notice pattern.

## 5. Phase 2 — Catalog: SQL filtering, sorting, count, pagination

### Files

- **New** `src/modules/catalog/browse-filters.ts` — pure parsing/validation, no DB import:
  - `parseCatalogFilters(searchParams)` →
    `{ q, category, productType, inStock, sort, attributes, page }`
  - whitelists: `sort ∈ {featured,newest,price-asc,price-desc}`,
    `type ∈ {physical,digital,booking,service}`; unknown values fall back
    (sort → `featured`, type → no filter).
  - caps: `q ≤ 100` chars, attr key ≤ 64, attr value ≤ 128.
  - repeated values use the last value (current behavior).
- **New** `src/modules/catalog/browse.ts` — DB query shape:
  - a reusable display-variant lateral subquery;
  - `loadCatalogPage(db, filters)`;
  - `loadFeaturedProducts(db, limit)`;
  - a count query that only joins the display variant when `inStock=1`.
  - All functions accept an optional `db: Database` so tests can inject an instrumented client.
- **Rewrite** `src/app/[locale]/catalog/catalog-data.ts` as the thin route adapter: parse →
  query → view model. Keep it the route-owned data file named in `PAGES_SPEC`.
- **Update** `src/app/[locale]/catalog/page.tsx`:
  - render the range, footer, out-of-range state, and cap notice;
  - preserve `type`/`inStock` as hidden inputs in the GET form;
  - pass **page rows** and `totalCount` to `CommerceScreen`;
  - keep `ItemList` JSON-LD over the visible page only.
- **New** `src/app/[locale]/catalog/catalog-pagination.tsx` — route-owned footer.

### Query shape

Use Drizzle's `leftJoinLateral` rather than a hand-written string query:

```ts
const displayVariant = db
  .select({
    productId: productVariants.productId,
    priceInCents: productVariants.priceInCents,
    compareAtPriceInCents: productVariants.compareAtPriceInCents,
    currency: productVariants.currency,
    availableStock: sql<number>`coalesce(${inventoryLevels.availableStock}, 0)`.as(
      "available_stock",
    ),
  })
  .from(productVariants)
  .leftJoin(inventoryLevels, eq(inventoryLevels.variantId, productVariants.id))
  .where(eq(productVariants.productId, products.id))
  .orderBy(desc(productVariants.isActive), asc(productVariants.createdAt), asc(productVariants.id))
  .limit(1)
  .as("display_variant");
```

Base query:

- `from(products)`
- `leftJoin(categories, eq(categories.id, products.categoryId))`
- ``leftJoinLateral(displayVariant, sql`true`)``
- `where`:
  - `products.isArchived = false`
  - `q`: `(title ILIKE pattern OR description ILIKE pattern)`
  - `category`: `categories.slug = category`
  - `type`: `products.productType = type`
  - `attr_*`: `lower(products.attributes ->> key) = lower(value)` (AND across facets)
  - `inStock=1`: `coalesce(display_variant.available_stock, 0) > 0`
- `orderBy`:
  - `featured|newest`: `products.createdAt DESC, products.id DESC`
  - `price-asc`: `display_variant.price_in_cents ASC, products.id ASC`
  - `price-desc`: `display_variant.price_in_cents DESC, products.id ASC`
- `limit(24).offset((page - 1) * 24)`

Count query: same `from`/joins/`where`, `count(*)::int`. Add the lateral join only when
`inStock=1`; sort does not affect the total.

This is **two statements per catalog request**, plus the category list — constant regardless
of product count. If `leftJoinLateral` typing or plans fight us, fall back to the equivalent
raw `sql` CTE/query with the same shape; the acceptance criteria are about behavior and
measurement, not the builder.

### Page-state contract

| Condition                                 | UI                                                         |
| ----------------------------------------- | ---------------------------------------------------------- |
| `totalCount === 0` and filters active     | existing `catalog-no-results` empty state                  |
| `totalCount === 0` and no filters         | existing `catalog-empty` empty state                       |
| `totalCount > 0` and `rows.length === 0`  | new out-of-range state: honest total, "Back to first page" |
| `page === STOREFRONT_MAX_PAGE && hasNext` | cap notice instead of Next (ADR-039 wording pattern)       |
| otherwise                                 | grid + "Showing X–Y of Z" + Previous/Next                  |

`hasNext = offset + rows.length < totalCount`. `hasPrev = page > 1`.

### i18n

Add to both `messages/en.json` and `messages/es-MX.json` under `Catalog`:

- `showingRange` — "Showing {start}–{end} of {total} products"
- `pagination`, `previousPage`, `nextPage`, `pageNumber`, `paginationCap`
- `pageOutOfRangeTitle`, `pageOutOfRangeHint`, `backToFirstPage`

Keep `showingCount` for the zero-result path or remove it after confirming nothing else uses
it. The bilingual parity test enforces the Spanish keys.

## 6. Phase 3 — Home and PDP joined reads

### Home (`src/app/[locale]/page.tsx`)

Replace the `1 + 8×2` loop with one relational read:

- `db.query.products.findMany({ where: isArchived=false, orderBy: [createdAt DESC, id DESC],
limit: 8, with: { category: true, variants: { orderBy: [isActive DESC, createdAt ASC,
id ASC], with: { inventoryLevel: true } } } })`
- map the first (active-preferred) variant to `priceInCents`, `currency`,
  `compareAtPriceInCents`, `availableStock`.
- keep the category strip query, ordered deterministically (`sortOrder`, `name`) instead of
  relying on physical order.

Constant statements, independent of product/variant count.

### PDP (`src/app/[locale]/products/[slug]/product-data.ts`)

Replace `1 + N` inventory reads with one relational read:

- `db.query.products.findFirst({ where: slug + isArchived=false, with: { variants: {
orderBy: [createdAt ASC, id ASC], with: { inventoryLevel: true } }, images: { orderBy:
sortOrder }, options: { orderBy: sortOrder, with: { values: { orderBy: sortOrder } } } } })`
- **Do not** filter `isActive` here. All variants still render; inactive-variant correctness
  is ISS-192.
- map `customOptions` from the nested rows; keep the returned shape used by the page.

Constant statements, independent of variant count.

`generateMetadata` still performs its own small product/image read; that is constant and
pre-existing. Optionally wrap a shared `cache()` lookup if the duplicate read is easy to
remove without changing behavior.

## 7. Phase 4 — Rendering exports and #83 handoff

Add to the three browsing routes:

```ts
// Request-time by construction: the localized shell reads cookies (theme/session),
// catalog reads searchParams, and catalog/PDP read the CSP nonce from headers.
// `revalidate` is inert here; #83 owns CDN/invalidation once the shell is split.
export const dynamic = "force-dynamic";
```

- Home: `src/app/[locale]/page.tsx`
- Catalog: `src/app/[locale]/catalog/page.tsx`
- PDP: `src/app/[locale]/products/[slug]/page.tsx`

No `revalidate`. No cacheable-shell refactor in this issue. Comment on #83 with the measured
result and the fact that its timer criterion is blocked on shell decoupling.

## 8. Phase 5 — Tests

### Unit (`tests/unit/catalog-browse-filters.test.ts`)

- defaults and normalization
- invalid/unsafe/repeated `page` values
- cap clamp
- sort/type whitelists
- `q`/attr length caps
- wildcard escaping (`%`, `_`, `\`)
- filter-preserving `catalogPageHref`, page 1 omission
- range math (`start`, `end`, `hasNext`, out-of-range/cap decisions)

Optional footer render test only if it adds signal; the pure helpers and E2E cover behavior.

### Integration (`tests/integration/catalog-storefront.test.ts`, real PostgreSQL)

Seed ≥ 30 products with mixed:

- categories, `productType`, attributes, sale prices
- active/inactive variants and stock levels
- archived products
- prices with ties to prove the `id` tie-break

Assert:

- each filter (`q`, category, type, `inStock`, `attr_*`) and combined filters
- case-insensitive search and attribute matching; literal `%`/`_` do not act as wildcards
- all three sorts, including deterministic ties
- pagination: union of all pages = total set, no duplicate/missing rows for a fixed dataset
- `totalCount`, archived exclusion, out-of-range page
- display-variant rule (active preferred, all-inactive fallback)
- **statement count** with an instrumented `postgres(url, { debug })` client: catalog page =
  constant 2 (+ categories), home/PDP constant, independent of fixture count
- a quote/wildcard injection-shaped `q` returns safely

### E2E

**`tests/e2e/catalog-pagination.spec.ts`**

- create 30 prefixed products + one variant/stock each in `beforeAll`; delete in `afterAll`
- `?q=<prefix>` isolates from seed/integration fixtures
- page 1 = 24 cards, page 2 = 6; no overlap/missing
- `q` + `sort` preserved on Next; filter change resets to page 1
- showing-range text; out-of-range state; invalid page → page 1
- cap notice is covered by unit tests rather than seeding ~960k rows

**`tests/e2e/product-visibility-no-redeploy.spec.ts`**

- create a product through `/en/admin/products/new` (reuse the pattern in
  `tests/e2e/iss-202-forms.spec.ts`)
- assert it appears on `/en`, `/en/catalog` (newest-first page 1), and
  `/en/products/<slug>` without a restart
- clean up the product

**Update `tests/e2e/catalog-sale-attributes.spec.ts`**

This is a required adaptation, not a weakened test. With newest-first + page size 24, the
seeded hoodie may no longer be on unfiltered page 1 because integration tests accumulate newer
products. Change the two unfiltered visits to `?q=hoodie` / `?q=consultation`. The assertions
on badges, prices, and facets stay identical.

**Regression:** `storefront.spec.ts`, `seo-metadata.spec.ts`, i18n parity.

## 9. Phase 6 — Performance and indexes (`SR-AC-08`, `SR-AC-11`)

### Benchmark

Add `scripts/bench/storefront-catalog.ts`, modeled on `scripts/bench/admin-pagination.ts`:

- safety guard: local host only, DB name must contain `catalog_bench`, refuses production
- `--seed` creates 10,000 products with variants/inventory/attributes/categories
- `--count` runs the new query through a `debug` client and prints statement counts
- `--plans` runs `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` for:
  - page 1, default sort
  - deepest real page (`ceil(10_000 / 24) = 417`)
  - page 1, `price-asc` and `inStock=1`
  - category-filtered page 1
- `--json` for a compact evidence artifact
- `--indexes` / `--drop-indexes` for candidates

Budget: ≤ 250 ms locally for page 1 and the deepest page. Do not claim production latency.

### Index policy

No index is added unless the plan shows it is needed. Candidates to measure:

- `(category_id, created_at, id)` for category-filtered browse
- partial `(created_at, id) WHERE is_archived = false` for the default browse
- partial `(product_id, is_active DESC, created_at, id)` for the display-variant lateral
- a trigram index for `ILIKE '%q%'` **only** if search is measured as the bottleneck; it needs
  `pg_trgm` and a migration, so it is a last resort.

If a candidate wins, add it in an expand migration generated with `npm run db:generate` after
rebasing on current `main` (the next number depends on whether PR #178 takes `0017`), update
`schema.ts` and `DOMAIN-MAP.md`, and paste the before/after plans into #176. If the lateral
shape is the bottleneck for price/in-stock queries, switch to a raw `DISTINCT ON`
display-variant CTE and re-measure before adding indexes.

## 10. Phase 7 — Documentation (ADR-030)

| File                                   | Change                                                                                                                                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `docs/specs/PAGES_SPEC.md` §3.1–3.3    | add `?page`, `?category`, `?inStock=1`; make `?type` and `?sort=newest` truthful; page size 24, max page 40,000, range/cap/out-of-range copy; rendering mode and why `revalidate` is absent; note type/facet **UI** is ISS-192 |
| `docs/architecture/ARCHITECTURE.md` §4 | new "Storefront browsing data access" subsection: route adapter + module query boundary, display-variant lateral, constant statements, dynamic shell reason                                                                    |
| `docs/operations/OPERATIONS.md`        | rendering/cache boundary: browsing routes are `force-dynamic`; no ISR/tag invalidation yet; #83 owns CDN/cache work                                                                                                            |
| `docs/planning/STOREFRONT-AUDIT.md`    | resolution notes: F-P01/F-P02 resolved by #176; F-C01 re-baselined (dynamic, not static); F-C02/F-C04 remain ISS-192                                                                                                           |
| `docs/adr/`                            | no new ADR. `force-dynamic` records existing behavior; a cacheable-shell split would need one                                                                                                                                  |
| `README.md`                            | only if the page cap/pagination becomes a documented user-facing limit; otherwise no change                                                                                                                                    |
| `docs/architecture/DOMAIN-MAP.md`      | only if an index/migration lands                                                                                                                                                                                               |

No design-system component is added, so no `manifest.ts` / `COMPONENT-CATALOG.md` change. Run
`npm run catalog:check` anyway.

## 11. Verification and evidence

Commands:

```bash
npm run db:migrate && npm run db:seed
npx vitest run tests/unit/catalog-browse-filters.test.ts tests/unit/admin-list-pagination.test.tsx
npx vitest run tests/integration/catalog-storefront.test.ts tests/integration/catalog.test.ts
npx playwright test tests/e2e/catalog-pagination.spec.ts \
  tests/e2e/product-visibility-no-redeploy.spec.ts \
  tests/e2e/catalog-sale-attributes.spec.ts \
  tests/e2e/storefront.spec.ts tests/e2e/seo-metadata.spec.ts
npm run typecheck && npm run lint && npm run catalog:check
bash scripts/verify.sh
```

Evidence to attach to #176:

- `SR-AC-01`: build route table + response headers before any rendering code change.
- Before/after statement counts for home/catalog/PDP.
- `EXPLAIN (ANALYZE, BUFFERS)` JSON + timings for page 1 and page 417 on the 10k seed.
- Pagination traces: page 1 / middle / last / out-of-range, filters preserved.
- Created-in-admin product E2E output.
- Index measurement if an index is added.
- CI run URL or a documented local `verify.sh` with its limits.

## 12. Risks and mitigations

| Risk                                                                                                      | Mitigation                                                                                               |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Newest-first + accumulated fixtures moves seeded products off page 1 and breaks `catalog-sale-attributes` | Update that spec to use `?q=` isolation; this is a real pagination consequence, not a weakened assertion |
| Per-row lateral lookups make price/in-stock queries slow                                                  | Benchmark gate; omit the lateral from count when not needed; fall back to a `DISTINCT ON` CTE if needed  |
| Drizzle lateral typing is awkward                                                                         | Fall back to a parameterized `sql` query with the same shape; behavior and evidence stay the same        |
| Active-preferred display variant changes a price/stock badge                                              | Explicit decision above; all-inactive products keep their first variant's values; document in PAGES_SPEC |
| Page cap looks like silent truncation                                                                     | Visible `role="status"` cap notice + out-of-range state with honest total; unit tests for the clamp      |
| Overlap with ISS-192 on the same files                                                                    | Land #176 first; ISS-192 rebases on the new browse module                                                |
| Concurrent agents share Docker/Playwright                                                                 | Worktree per `WORKFLOW.md` §6; serialize `verify.sh`                                                     |

## 13. AC coverage map

| AC         | Where it lands                                                          |
| ---------- | ----------------------------------------------------------------------- |
| `SR-AC-01` | Phase 0 measurement + issue comment; Phase 4 exports                    |
| `SR-AC-02` | Phase 3 home relational read; statement-count integration test          |
| `SR-AC-03` | Phase 3 PDP relational read; all variants preserved                     |
| `SR-AC-04` | Phase 2 SQL predicates/sorts; integration parity tests                  |
| `SR-AC-05` | Phase 2 page window + Phase 5 pagination E2E                            |
| `SR-AC-06` | Phase 2 out-of-range state; Phase 5 unit/E2E                            |
| `SR-AC-07` | `STOREFRONT_MAX_PAGE` + cap notice + PAGES_SPEC                         |
| `SR-AC-08` | Phase 6 benchmark + evidence                                            |
| `SR-AC-09` | Phase 5 no-redeploy E2E; dynamic by construction                        |
| `SR-AC-10` | Phase 5 regression specs + updated catalog spec                         |
| `SR-AC-11` | Phase 6 measure-first index policy                                      |
| `SR-AC-12` | Phase 7 docs                                                            |
| `SR-AC-13` | Reuse `Button`/`Link`/`EmptyState`; no manifest change; `catalog:check` |

**Size:** L — roughly 3–4 engineering days, with the benchmark and evidence capture being the
long pole.

**First action after the decisions are confirmed:** run the baseline and `SR-AC-01`
measurement, post the result to #176, and only then start the query rewrite.

## 14. Implementation checklist

- [ ] Baseline recorded; `SR-AC-01` measured and posted to #176
- [ ] Shared pagination helpers extracted; admin re-exports them
- [ ] Catalog parser + SQL filter/sort/count/pagination implemented
- [ ] Catalog range, footer, out-of-range state, and cap notice implemented
- [ ] Home and PDP relational reads implemented
- [ ] `force-dynamic` exports added with the measured reason
- [ ] Unit, integration, E2E, and statement-count tests green
- [ ] 10k-seed benchmark recorded; index decision justified by plans
- [ ] ADR-030 docs updated
- [ ] #83 updated with the measured rendering result
- [ ] `bash scripts/verify.sh` green (or CI green with a documented exception)
