# Domain: Catalog, Pricing Representation & Inventory

Sources: `modules/catalog/*`, `modules/inventory/*`, `modules/pricing/*`, table definitions in
`src/infrastructure/db/schema.ts`.

## Tables

- `categories`, `products`, `product_variants`, `product_images`, `inventory_levels`
- `product_options`, `product_option_values` (ISS-115, purchase-time customizations)
- Money is integer minor units (`price_in_cents`); no floating point.
- `products.product_type` distinguishes `physical`, `digital`, `booking`.
- Inventory lives in `inventory_levels(variant_id pk, total_stock, reserved_stock, available_stock)`.
- Sale pricing (ISS-113): `product_variants.compare_at_price_in_cents` is **display-only** — checkout,
  the pricing engine, and payment providers always charge `price_in_cents`; it never feeds money
  movement. `weight_grams` / `dimensions_json` (nullable) are reserved for future carrier
  integrations and are not used by any pricing or inventory math.
- Cross-reference (ISS-114): `newsletter_subscribers` (marketing/lead-capture table,
  `modules/marketing/*`, `actions/newsletter.ts`) is a sibling read-model — it is not catalog
  data, but the runtime sitemap enumerates **non-archived** `products` (`is_archived = false`),
  the same filter the catalog grid uses. Subscriber emails are normalized to lowercase and
  deduped by a `lower(email)` unique index; the address is never logged. See
  `docs/specs/PAGES_SPEC.md` §6.4 for the capture contract.

## JSON boundaries (authoritative 4-way distinction)

| Field / table                                         | Scope                        | Purpose                                                               | Examples                                        |
| ----------------------------------------------------- | ---------------------------- | --------------------------------------------------------------------- | ----------------------------------------------- |
| `products.metadata` (existing)                        | Internal / system            | Operational or integration data; never rendered as storefront filters | `{"erpId": "...", "taxCategory": "..."}`        |
| `products.attributes` (ISS-113)                       | Public product specs         | Customer-facing, filterable specifications                            | `{"material": "Merino Wool", "fit": "Regular"}` |
| `product_variants.options` (existing)                 | SKU-defining axes            | Variant dimensions that map to a SKU and inventory row                | `{"size": "M", "color": "Black"}`               |
| `product_options` + `product_option_values` (ISS-115) | Purchase-time customizations | Per-item personalization/add-ons, no separate inventory SKU           | "Engraving Text", "Gift Wrap (+$5.00)"          |

ISS-115 semantics (implemented):

- Option `type` is `select` (≥1 value, pick one), `checkbox` (exactly one value — the add-on
  label + delta), or `text` (no values; free text per line item, ≤200 chars after trim).
  Rules are enforced by `CreateProductSchema`.
- `cart_items.selected_options` stores option-id → `{ valueId } | { text }` references only.
  The same variant with identical (normalized) selections merges into one cart line;
  different selections are distinct lines (no DB uniqueness on `(cart_id, variant_id)`).
- **Money rule:** price deltas are computed server-side from `product_option_values` only —
  never from client input. Cart line totals and checkout totals use the effective unit price
  (base + per-unit deltas); `order_items.unit_price_in_cents` stores that effective price, so
  `unit * quantity === total` holds on every line.
- Checkout freezes the resolved selections into `order_items.options_snapshot` (ordered array —
  deliberate deviation from the original `default '{}'` sketch, which cannot express ordering):
  `{ optionId, optionName, valueType, valueLabel? | text?, priceDeltaInCents }`.
- Reads are defensive: a stored selection whose option/value no longer exists is skipped
  (writes are gated by validation, so this only happens after merchant deletions).

## Product image storage contract (ISS-218)

`product_images.url` is a historical column name with two permitted meanings:

- **Uploaded images:** a private object key (`products/<productId>/<ts>-<uuid>-<slug>.<ext>`). Readers
  resolve a stable public path, `/api/v1/products/{productId}/images/{imageId}`, which streams the
  object with a derived content type and a cache header. The bucket key is never returned to the
  storefront, Open Graph metadata, JSON-LD, or admin API.
- **Legacy create-form images:** an absolute `http(s)` URL. It is passed through unchanged; the public
  image route redirects to it if requested directly.

Uploads require `catalog:manage`, re-check the declared MIME against magic numbers, enforce the 5 MiB
file limit and the 10-image per-product cap, and read the request body through a bounded stream before
parsing multipart. The cap check and insert are serialized per product with a transaction-scoped
advisory lock, and `sortOrder` is assigned inside that lock. `DELETE
/api/v1/admin/products/{id}/images/{imageId}` deletes the object, removes the row, and compacts the
remaining sort order; an external legacy URL is detached without an object-store call. See
`docs/specs/ADMIN_SPEC.md`/OpenAPI for the admin surface.

## Admin create form (ISS-170)

The create route requires `catalog:manage` before reading categories; its action
checks the same capability before validation or writes. In addition to the legacy
single-variant fields it accepts `productType`, `categoryId`, `productAttributes`,
`metadata`, `images`, and `options`. The last four use JSON text; the schema validates
object/array shapes and option rules before the transactional catalog service runs.
Blank values use schema defaults, while malformed or schema-invalid JSON is rejected
instead of silently discarded. The action also accepts `attributes` as an alias and
`productMetadata`, `productImages`, and `productOptions` as aliases. This form does
not configure booking duration, buffer, or assignee mode. Example values for the four
JSON fields are:

```json
{"material":"cotton"}
{"erpId":"123"}
[{"url":"https://example.com/product.jpg","altText":"Product","sortOrder":0}]
[{"name":"Size","type":"select","required":true,"values":[{"value":"Small","priceDeltaInCents":0}]}]
```

## Admin catalog import (ISS-213 v1)

`/admin/products/import` accepts **CSV, TSV, JSON, and NDJSON** under
`catalog:manage`. CSV/TSV use one row per variant with the product columns
repeated and JSON columns for `attributes`, `metadata`, `variantOptions`,
`optionDefinitions`, and `images`; JSON is an array of product objects; NDJSON is
one product object per line.

The wizard previews the file without writing catalog rows, reports row/field
issues, and commits only after confirmation. The commit requires a short-lived
signed token for the same actor, file hash, format, and preview; a new preview
starts a new import, while retrying the same preview recovers the committed
result from the audit record instead of duplicating rows. The v1 commit is **create-only**:
within-file duplicates, existing slugs/SKUs, and unknown category slugs are
errors, and all products/variants are written in one transaction (with an audit
row). The limit is 5,000 records / 10 MB; the API route enforces the byte cap.

Remaining #213 scope: update/upsert by SKU/slug, delta stock, image/option
updates on existing products, the presigned upload path needed above Vercel's
request limit, and the background-job path for very large files.

## Concurrency-safe reservations

`modules/inventory/service.ts` locks rows with `SELECT ... FOR UPDATE`, sorting variant IDs deterministically
to avoid deadlocks, then moves `available_stock -> reserved_stock`. Commit reduces `total_stock` and
`reserved_stock`; release reverses the reservation.

## Public operations

`catalogService.listCategories/listProducts/getProductBySlug/getProductById/createProduct/archiveProduct/loadOptionDefinitions`;
`inventoryService.getStock/reserveStock/releaseReservation/commitStock/adjustStock`;
`catalog/customizations` pure helpers (`normalizeSelections/resolveSelections/computeOptionsDeltaInCents/stableSelectionsKey`);
`pricing` pure helpers (`calculateOrderTotals`, `formatMoney`).

## Tests

`tests/integration/catalog.test.ts` (3), `tests/integration/inventory.test.ts` (3),
`tests/integration/admin-product.test.ts` (1), `tests/integration/product-customizations.test.ts` (5),
`tests/unit/pricing.test.ts` (5), `tests/unit/product-customizations.test.ts` (10).
