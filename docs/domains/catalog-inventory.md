# Domain: Catalog, Pricing Representation & Inventory

Sources: `modules/catalog/*`, `modules/inventory/*`, `modules/pricing/*`, table definitions in
`src/infrastructure/db/schema.ts`.

## Tables

- `categories`, `products`, `product_variants`, `product_images`, `inventory_levels`
- Money is integer minor units (`price_in_cents`); no floating point.
- `products.product_type` distinguishes `physical`, `digital`, `booking`.
- Inventory lives in `inventory_levels(variant_id pk, total_stock, reserved_stock, available_stock)`.
- Sale pricing (ISS-113): `product_variants.compare_at_price_in_cents` is **display-only** — checkout,
  the pricing engine, and payment providers always charge `price_in_cents`; it never feeds money
  movement. `weight_grams` / `dimensions_json` (nullable) are reserved for future carrier
  integrations and are not used by any pricing or inventory math.

## JSON boundaries (authoritative 4-way distinction)

| Field / table | Scope | Purpose | Examples |
|---|---|---|---|
| `products.metadata` (existing) | Internal / system | Operational or integration data; never rendered as storefront filters | `{"erpId": "...", "taxCategory": "..."}` |
| `products.attributes` (ISS-113) | Public product specs | Customer-facing, filterable specifications | `{"material": "Merino Wool", "fit": "Regular"}` |
| `product_variants.options` (existing) | SKU-defining axes | Variant dimensions that map to a SKU and inventory row | `{"size": "M", "color": "Black"}` |
| `product_options` + `product_option_values` (ISS-115, planned) | Purchase-time customizations | Per-item personalization/add-ons, no separate inventory SKU | "Engraving Text", "Gift Wrap (+$5.00)" |

Planned snapshot for ISS-115: `order_items.options_snapshot` (JSONB); price deltas are computed
server-side from `product_option_values`, never from client input.

## Concurrency-safe reservations

`modules/inventory/service.ts` locks rows with `SELECT ... FOR UPDATE`, sorting variant IDs deterministically
to avoid deadlocks, then moves `available_stock -> reserved_stock`. Commit reduces `total_stock` and
`reserved_stock`; release reverses the reservation.

## Public operations

`catalogService.listCategories/listProducts/getProductBySlug/getProductById/createProduct/archiveProduct`;
`inventoryService.getStock/reserveStock/releaseReservation/commitStock/adjustStock`;
`pricing` pure helpers (`calculateOrderTotals`, `formatMoney`).

## Tests

`tests/integration/catalog.test.ts` (3), `tests/integration/inventory.test.ts` (3),
`tests/integration/admin-product.test.ts` (1), `tests/unit/pricing.test.ts` (5).
