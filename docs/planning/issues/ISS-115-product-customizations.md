# ISS-115: Purchase-Time Product Customizations

- **Status**: Open
- **Epic**: `EPIC-011`
- **Priority**: P1
- **Depends on**: ISS-113 (product attributes/fields), ISS-104 (theming for PDP)
- **Labels**: `product`, `cart`, `orders`, `schema`

## Problem

Merchants need per-item personalization/add-ons that do not create separate inventory SKUs
(e.g. "Engraving Text", "Gift Wrap (+$5.00)"). Today `order_items` snapshots only product/variant/sku/price.

## Boundaries (see docs/domains/catalog-inventory.md)

- `products.metadata` = internal/operational JSONB
- `products.attributes` (ISS-113) = public/filterable specs
- `product_variants.options` = SKU-defining axes
- **this issue** = purchase-time customizations, snapshotted into `order_items.options_snapshot`

## Scope

1. Tables (drizzle migration):
   - `product_options(id, product_id -> products cascade, name, type select|text|checkbox, required bool,
     sort_order int, timestamps)`
   - `product_option_values(id, option_id -> product_options cascade, value text,
     price_delta_in_cents int default 0, sort_order int, timestamps)`
2. Columns: `cart_items.selected_options jsonb default '{}'`, `order_items.options_snapshot jsonb default '{}'`.
3. Catalog service: create/read products with options and values.
4. Cart: validate selections server-side (required options present; each value belongs to its option;
   text/checkbox shape enforced). **Price deltas are computed from `product_option_values` only — never from client input.**
5. Checkout: snapshot validated selections into `order_items.options_snapshot`; pricing uses server deltas.
6. UI: PDP option inputs; cart/drawer and order confirmation display selections; admin product form (ISS-117-P1) manages options.

## Dependency status (2026-12-03)

ISS-113 has landed (`products.attributes` JSONB + migration `0003`, sale/logistics variant
columns); ISS-104 is merged (screens/slots live). With the ISS-113 AC-3 reassignment recorded in
its spec, the custom-options tables (`product_options`, `product_option_values`) and
`order_items.options_snapshot` are owned **exclusively** by this issue — no duplicate schema work
is pending elsewhere.

## Pre-work (inspect-first)

`cart_items` has `UNIQUE(cart_id, variant_id)`; inspect `modules/cart/service.ts` merge/update paths before
adding `selected_options` (same variant with different options may need a distinct line — decide and document).

## Acceptance Criteria

- [ ] Migration applied; schema/types updated; no client-supplied price deltas accepted.
- [ ] Cart rejects missing required options and invalid option/value pairs.
- [ ] Checkout snapshots immutable selections; order totals include server-computed deltas.
- [ ] Unit tests: validation + delta pricing. Integration: create product with options -> add to cart -> checkout snapshot.
- [ ] i18n keys in both locales (ISS-106 scanner green); docs updated (catalog-inventory, orders/payments domain docs, PAGES_SPEC).

## Verification

```bash
npm run db:generate && npm run db:migrate
npm run typecheck && npm run lint
npm run test:unit && npm run test:integration
bash scripts/verify.sh
```
