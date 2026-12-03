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

## Pre-work (inspect-first) — RESOLVED 2026-12-04

The pre-work note assumed `cart_items` has `UNIQUE(cart_id, variant_id)`; inspection showed **no such DB
constraint** — line uniqueness was only an app-level convention in `addItem` (select-by-variant → merge).
**Decision (implemented + documented in `docs/domains/catalog-inventory.md`):** the same variant with
identical *normalized* selections merges into one line; different selections are distinct lines. The
stock check in `addItem` and the `mergeGuestCart` clamp now aggregate per variant across all lines,
so the multi-line model cannot over-reserve. Checkout reservation was already variant-aggregated
(`reserveStock` sums quantities per `variantId`), so duplicate lines are safe by construction.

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

### Implementation record (2026-12-04)

- **Schema/migration:** `product_options` + `product_option_values` (cascade FKs, sort orders,
  `price_delta_in_cents` on values only); `cart_items.selected_options jsonb not null default '{}'`
  (option-id → `{valueId}` | `{text}` references); `order_items.options_snapshot jsonb not null
  default '[]'` — deliberate deviation from the `'{}'` sketch: snapshots are ordered records, and a
  JSON array expresses that directly. Migration `0004_legal_alex_power.sql` (additive only).
- **Checkbox semantics:** a checkbox option carries exactly one value row (label + optional delta),
  keeping the money rule intact — every delta lives in `product_option_values`, never on the option
  row or client input. Enforced by `CreateProductSchema` (select ≥1 value, checkbox =1, text =0).
- **Pricing:** cart reads resolve deltas server-side; line totals and checkout totals use the
  effective unit price (base + per-unit deltas). `order_items.unit_price_in_cents` stores the
  effective price so `unit * quantity === total` holds; the frozen breakdown (names, purchased
  labels/text, deltas) lives in `options_snapshot`. `PaymentOrderInput` items inherit the effective
  price from `order_items`; providers never see raw client input.
- **Pure core:** `src/modules/catalog/customizations.ts` (`normalizeSelections`,
  `resolveSelections`, `computeOptionsDeltaInCents`, `stableSelectionsKey`) — no DB imports;
  defensive read path skips selections whose definitions were deleted post-add.
- **UI:** PDP renders select/text/checkbox inputs with delta chips and required-gating
  (`pdp.customOptionsTitle`, `textPlaceholder`, `choosePlaceholder`, `requiredOptionHint`,
  `missingRequiredOptions` in en + es-MX); cart page, drawer, order confirmation and the order
  confirmation email render the selections/snapshot lines.
- **Tests:** `tests/unit/product-customizations.test.ts` (10),
  `tests/integration/product-customizations.test.ts` (5: creation rules, rejection cases,
  merge/split lines, checkout snapshot + delta pricing). Integration verification runs in CI
  Gate 4 (no local Docker); local gates run typecheck, lint and `test:unit`.
- **Docs (ADR-030):** `docs/domains/catalog-inventory.md` (boundary table now implemented,
  semantics section), `docs/domains/payments.md` (effective unit price in provider line items),
  `docs/specs/PAGES_SPEC.md` §3.3/§3.4.
- **Out of scope (as specified):** admin product form for managing options → ISS-117.
