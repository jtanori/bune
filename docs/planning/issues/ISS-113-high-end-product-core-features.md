# ISS-113: Expand Product Core for First-World E-Commerce Capabilities

- **Status**: Open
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

## Verification
~~~bash
npm run db:generate
npm run db:migrate
npm run typecheck
npm run test:integration
~~~
