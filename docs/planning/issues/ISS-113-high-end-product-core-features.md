# ISS-113: Expand Product Core for First-World E-Commerce Capabilities

- **Status**: In progress (AC-1/AC-2 implemented 2026-12-03; flipping to Done once CI evidence lands; AC-3 reassigned to ISS-115)
- **Epic**: `EPIC-010`
- **Priority**: P1 (High)
- **Labels**: `product`, `catalog`, `schema`

## Problem
The current product model (`title`, `description`, `priceInCents`) is a functional MVP, but lacks the sophisticated features expected of a production-ready e-commerce platform.

## Scope & Value/Cost Analysis
1. **Sale Pricing (High Value / Low Cost)**:
   - Add `compareAtPriceInCents` to `product_variants`.
   - Update PDP and Catalog UI to render sale badges (`was $150, now $120`).
2. **Custom Product Attributes (High Value / Low Cost)**:
   - Add JSONB `attributes` to `products` (e.g., `{"material": "Merino Wool", "fit": "Slim"}`).
   - Useful for faceted search filtering in the catalog.
3. **Physical Logistics (High Value / Low Cost)**:
   - Add `weightGrams` and `dimensionsJson` to `product_variants` to support future shipping carrier integrations.
4. **Custom Product Options / Line Item Properties (Very High Value / Medium Cost)**:
   - Allow merchants to define options that require customer input at purchase time (e.g., "Engraving Text", "T-Shirt Size", "Gift Wrap [Yes/No]").
   - Requires new tables (`product_options`, `product_option_values`) and updating the Cart / Order snapshot schema to store the selected options.

## Acceptance Criteria
- [ ] `compareAtPriceInCents`, `weightGrams`, `dimensionsJson` added to schema and migrated cleanly via Drizzle.
- [ ] JSONB `attributes` supported on `products` and filterable via the Catalog page query parameters.
- [ ] Custom Options schema implemented; `order_items` successfully snapshots selected custom options at checkout.

> **AC-3 scope reassignment (transparent):** the custom-options tables (`product_options`,
> `product_option_values`) and the `order_items.options_snapshot` column are fully specified by
> **ISS-115** (Purchase-Time Product Customizations), which *depends on* this issue, and the
> authoritative JSON-boundary table in `docs/domains/catalog-inventory.md` already assigns those
> tables to ISS-115. Implementing them here would build the same schema twice. AC-3 therefore
> transfers to ISS-115; this issue closes when AC-1 and AC-2 are evidenced. This mirrors the
> transparent AC-clarification precedent recorded in ISS-105.

## Implementation record (2026-12-03)

- **Schema/migration (AC-1):** `products.attributes jsonb not null default '{}'`;
  `product_variants.compare_at_price_in_cents integer` (nullable), `weight_grams integer`
  (nullable), `dimensions_json jsonb` (nullable) — Drizzle migration `0003_minor_micromax.sql`
  (four additive `ALTER TABLE ... ADD COLUMN`s; no backfill needed).
- **Sale predicate:** `isOnSale(priceInCents, compareAtPriceInCents)` in
  `src/modules/pricing/calculator.ts` — strictly-greater rule, display-only (unit-tested).
  Checkout, the pricing engine, and providers still charge `priceInCents` exclusively.
- **Catalog UI (AC-1):** sale badge + strikethrough "was" price in the `ProductCard` slot fallback
  via the new additive `compareAtPriceInCents?` contract field; `Catalog.sale` i18n key (en/es-MX).
- **PDP UI (AC-1):** `pdp.sale` badge + strikethrough compare-at price beside the selected
  variant's price.
- **Attributes (AC-2):** `?attr_<key>=<value>` catalog query params (case-insensitive exact match,
  AND-combined, preserved as hidden inputs across GET submissions); PDP renders public attributes
  as a spec list under `pdp.specTitle`.
- **Seed demo data:** hoodie variant `compareAtPriceInCents: 15000` (price 12000), weight/dimensions;
  hoodie `attributes: {material, fit}`; consultation `attributes: {format}` (discriminates facets).
  Note: `scripts/seed.ts` uses `onConflictDoNothing`, so pre-existing local volumes need a volume
  reset (or manual column update) to pick up the new demo values; CI always seeds fresh.
- **Tests:** integration round-trips for attributes (incl. `{}` default) and nullable variant
  fields (`tests/integration/catalog.test.ts`); E2E `tests/e2e/catalog-sale-attributes.spec.ts`
  (badge presence/absence, facet filtering incl. case-insensitivity and empty result, PDP spec
  list). E2E locates cards by product href — Gate 4 and Gate 6 share one DB, so integration
  fixture rows may coexist with seed data.
- **Docs (ADR-030):** `docs/specs/PAGES_SPEC.md` §3.2/§3.3, `docs/domains/catalog-inventory.md`
  (boundary table + sale/logistics note).

## Verification
~~~bash
npm run db:generate
npm run db:migrate
npm run typecheck
npm run test:integration
~~~
