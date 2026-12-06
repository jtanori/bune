# ISS-170: Dashboard Sprint 0 — inventory adjust and product-create bypass

- **Issue**: ISS-170
- **Status**: Ready (specs complete; fixes verified against `main@85af9c9`)
- **Epic**: `EPIC-011` (parallel execution) / dashboard remediation block
- **Priority**: P0 — `catalog`, `inventory`, `dashboard`
- **Subsystem**: `src/app/[locale]/admin/page.tsx`, `src/app/actions/commerce.ts`, `src/app/actions/admin.ts`, `src/modules/catalog/service.ts`
- **Source**: `docs/planning/DASHBOARD-AUDIT.md` §2.1 **C-01**, **C-02**
- **GitHub**: to be created by `scripts/sync-issue-plans.ts`

## Problem

Two dashboard paths are broken in ways the UI hides.

### C-01 — Inventory adjust always throws

`admin/page.tsx:182` submits `name="delta"`. `adjustInventoryAction`
(`actions/commerce.ts:156`) reads `formData.get("adjustment")` → `null` →
`parseInt(null)` → `NaN` → `throw new Error("Invalid variant or adjustment
value")`.

The dedicated inventory page uses the correct field name
(`admin/inventory/page.tsx:76,84` pass `name="adjustment"`), so the bug is
dashboard-only — which makes it worse, not better: the dashboard is the first
screen an operator sees, and the error surfaces as an unhandled throw rather
than a form message.

**Verified on `main@85af9c9`:** `admin/page.tsx:182` still has `name="delta"`;
`actions/commerce.ts:156` still reads `"adjustment"`.

**Fix (S, mechanical):** rename the dashboard field to `adjustment`. One line.

### C-02 — `createProductAction` bypasses `catalogService.createProduct`

`actions/admin.ts:39-95` performs three separate non-transactional inserts
(product → variant → inventory level) and:

- ignores `productType`, `categoryId`, `attributes`, `metadata`, `images`,
  `options`, and booking config — so every UI-created product is `physical`
  (the schema default), and `PAGES_SPEC`'s claim to create digital/booking
  products is false for the UI;
- a slug/SKU collision throws a raw Postgres error (500), unlike
  `updateProductAction` which maps it to a friendly redirect;
- a partial failure leaves a product with no variant;
- `currency` is unvalidated (any string);
- `initialStock` `NaN` is not checked.

The API route correctly uses `catalogService` via `createProductForAdmin`. UI
and API have diverged on the same operation.

**Fix (M):** rewrite the action on top of `catalogService.createProduct` with
`CreateProductSchema`, mapping `ZodError` to `?error=invalid_input` and a unique
violation to `?error=duplicate_slug`.

## A new bug found while verifying C-02 (not in the audit)

The audit's C-02 lists "(c) partial failure leaves an orphan product with no
variant/inventory" and implies the action writes inventory correctly. It does
not. Verified on `main@85af9c9`:

```ts
// actions/admin.ts:83-91
await db.insert(inventoryLevels).values({
  variantId: variant.id,
  totalStock: initialStock,
  reservedStock: 0,
  // availableStock omitted
});
```

`inventory_levels.available_stock` is `integer NOT NULL DEFAULT 0`
(`schema.ts:325`). Omitting it writes **`available_stock = 0`** while
`total_stock = initialStock`.

This matters because availability is read from `available_stock`, not derived:

- `inventory/service.ts:52` — `const available = row ? row.availableStock : 0;`
- `inventory/service.ts:149` — `adjustStock` moves `available_stock` in lockstep
  with `total_stock`, so restocking cannot repair it.

**Consequence:** every product created through the UI dashboard is created with
**zero sellable stock**. Checkout throws `InsufficientStockError` for a product
whose admin screen displays a positive stock figure. The operator's only repair
is a manual adjustment equal to the stock they already entered.

`catalogService.createProduct` gets this right — it sets
`availableStock: variantInput.initialStock` (`service.ts:204-209`). So **C-02 is
not only an architectural cleanup: it is the fix for a live
created-products-cannot-sell bug.** That changes its priority from P1
"divergence" to P0 "the primary way of adding a product produces an unsellable
product".

This is recorded as **C-02a** and cross-referenced here rather than in
`DASHBOARD-AUDIT.md` C-02, because the audit's canonical text is being kept
(the finding is a correction of detail, not a competing finding). Per the
no-conflicting-items rule, `DASHBOARD-AUDIT.md` C-02 gains a pointer to this
section.

## Acceptance criteria

- **DSH-AC-01**: Adjusting stock from the dashboard changes the variant's
  `total_stock` **and** `available_stock` by the submitted amount. Covered by an
  integration test that posts the dashboard form field name, not the action's
  internal name — otherwise the test would pass with the bug present.
- **DSH-AC-02**: A negative adjustment that would exceed stock floors at zero
  rather than going negative (existing `GREATEST(0, …)` behaviour, asserted).
- **DSH-AC-03**: An unauthorized role gets a redirect/403, not a
  `throw`-shaped 500. `adjustInventoryAction` currently throws
  `Error("Forbidden: inventory:manage required")`, which surfaces as a 500.
- **DSH-AC-04**: Creating a product with `initialStock: 10` yields
  `total_stock = 10` **and** `available_stock = 10`, and the product can be
  added to a cart and checked out. This is the regression test for C-02a.
- **DSH-AC-05**: Creating a product honours `productType`, `categoryId`,
  `attributes`, `metadata`, `images`, and `options`.
- **DSH-AC-06**: A duplicate slug or SKU produces a redirect with an error code,
  not a 500.
- **DSH-AC-07**: An invalid `initialStock` (`NaN`, negative) is rejected with a
  form error, not written as `NaN`/negative.
- **DSH-AC-08**: Product creation is atomic — a failure at any step leaves no
  product row.

## Fix plan

1. **Rename the dashboard field** (`admin/page.tsx:182`): `delta` → `adjustment`.
   Mechanical, one line.
2. **Replace the throw with a redirect** in `adjustInventoryAction` for the
   authorization and validation branches, matching the rest of the admin
   actions' error style.
3. **Rewrite `createProductAction`** on `catalogService.createProduct`:
   - parse with `CreateProductSchema` (extend the form if needed to carry
     `productType`; default `physical`);
   - wrap in the service's transaction;
   - catch `ZodError` → `?error=invalid_input`, unique violation (`23505`) →
     `?error=duplicate_slug`;
   - redirect to `/[locale]/admin/products/[id]/edit` so the operator lands on
     the product they just made (currently returns to `/new?success=created`,
     which is also why the zero-stock bug went unnoticed — there is no screen
     showing the result).
4. **Backfill check** (read-only, not an automatic migration): a query listing
   variants where `total_stock > 0 AND available_stock = 0`, which identifies
   products created through the buggy action. Ship it as
   `scripts/audit/unsellable-stock.ts` — report only, no writes, because
   "available = total" may be wrong if stock was legitimately reserved.
5. Register the backfill query's findings in the release notes rather than
   auto-repairing. Deciding whether to trust `total_stock` is the operator's
   call.

## Tests

- Integration: dashboard adjust (both fields), floor-at-zero, unauthorized.
- Integration: product create → checkout succeeds (the C-02a regression).
- Integration: duplicate slug → redirect, not 500.
- Unit: `CreateProductSchema` rejects `NaN`/negative stock.
- E2E: dashboard adjust visible on the inventory page without a manual refresh.

## Risk

Low. All changes are inside admin actions and one field name. The one thing to
watch is that rewriting `createProductAction` changes where the operator is
redirected after creating a product — that is intentional, but any E2E that
asserts `/admin/products/new?success=created` must be updated in the same PR.

## Out of scope

`C-03` (order status vocabulary) and `C-04` (no order state machine) are
**ISS-175**; they are larger and will conflict with ISS-181's order-page work if
attempted together.

## References

- `docs/planning/DASHBOARD-AUDIT.md` §2.1 C-01, C-02, Appendix A
- `docs/planning/ACCOUNT-AUDIT.md` U-C01 (checkout identity, ISS-180)
- `src/modules/catalog/service.ts:169-230` — the correct write path
- `src/modules/inventory/service.ts:52,149` — why `available_stock` matters
