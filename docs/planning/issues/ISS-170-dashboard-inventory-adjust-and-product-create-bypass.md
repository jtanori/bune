# ISS-170: Dashboard Sprint 0 — inventory adjust and product-create bypass

- **Issue**: ISS-170
- **Status**: Verification (2026-12-06) — C-01 and C-02a shipped in PR #102 (merged 2026-12-06T03:36Z as `79aa8eb`), and the admin-page zero-stock and adjustment bugs are fixed and covered. **Reopened from Done on 2026-12-06:** DSH-AC-05 is materially unmet — `createProductAction` reads `productType` and `attributes` but never `categoryId`, `metadata`, `images` or `options`, so a submitted value for those is dropped before `CreateProductSchema` ever sees it (`src/app/actions/admin.ts:66-71`). The status was Done because §Residual described the gap; describing a gap is not meeting the criterion, and it left an unmet acceptance criterion under a Done spec. See §Acceptance criteria gap for what remains and why no issue owns it.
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

## Shipped (2026-12-06)

Both defects this spec was written for are fixed and on `main`. The section exists
because the spec said `Ready` while the fix was already merged, and nothing in the
tracker compared the two.

### C-01 — dashboard inventory adjust

`admin/page.tsx:187` now submits `name="adjustment"`, matching
`adjustInventoryAction` (`actions/commerce.ts:218`). The dedicated inventory page
already used the right name, so this was always the dashboard-only bug the audit
described.

### C-02 / C-02a — product create honours the service contract

`actions/admin.ts` parses the form into `CreateProductSchema`, calls
`catalogService.createProduct` in one transaction, and redirects to the new
product's edit page with `?success=created`. The three non-transactional inserts
that omitted `availableStock` are gone, so a dashboard-created product is
sellable, not merely visible.

### Evidence

- PR #102 — `fix(dashboard): inventory adjust + product-create bypass, and the unsellable-stock P0`.
- `tests/integration/dashboard-sprint0.test.ts` — 7 cases across DSH-AC-01…08,
  including the C-02a regression (create → cart) and the duplicate-slug redirect.
- `scripts/audit/unsellable-stock.ts` — read-only backfill report for products
  created through the old action, per the spec's operator-decides rule.

### Acceptance criteria gap — DSH-AC-05 (2026-12-06)

Reopened from `Done` the same day it was set, for one reason: the spec said Done while
DSH-AC-05 was not met. Recording a gap in prose does not discharge the criterion it belongs
to, and a Done spec is what the tracker reads when deciding an issue can close.

**What AC-05 asks for:** creating a product honours `productType`, `categoryId`,
`attributes`, `metadata`, `images`, and `options`.

**What `createProductAction` actually reads** (`src/app/actions/admin.ts:66-71`):

| Field         | Read from the form?            | Reaches `CreateProductSchema`?             |
| ------------- | ------------------------------ | ------------------------------------------ |
| `productType` | yes — defaults to `"physical"` | yes                                        |
| `attributes`  | yes — `parseJsonObject`        | yes                                        |
| `categoryId`  | **no**                         | no — a submitted value is silently dropped |
| `metadata`    | **no**                         | no                                         |
| `images`      | **no**                         | no                                         |
| `options`     | **no**                         | no                                         |

`updateProductAction` does read `categoryId` (`:132,142`), so create and update disagree on
the same field — which is how this survived: the edit form works, so the gap looks like a
missing input rather than a missing read.

**Two separate defects, and only one is a UI problem.** The new-product form has no
`productType`/`categoryId`/`metadata`/`images`/`options` inputs, so every UI-created product
is `physical` by schema default. But even with those inputs added, the action above would
still drop four of the six fields. Fixing the form alone would produce a control that writes
nothing — the exact shape of C-02's original bug.

**Why it sits here rather than in an issue.** ISS-170 was never given a GitHub issue; its
`GitHub` line is a `sync-issue-plans` placeholder. There is no issue to reopen, so the
status lives in this document until one exists. **Action for the owner:** create the issue
(or decide the gap is deferred), then either close it against the fixed action or record a
waiver here. Until then this spec is `Verification`, not `Done`.

**What is not in question.** C-01 (the adjustment field rename, `admin/page.tsx:182`) and
C-02a (the zero-stock regression) are fixed and test-covered; `dashboard-sprint0.test.ts`
covers DSH-AC-01…08 minus AC-05, which it cannot cover because the action discards the
input.

### Residual, deliberately out of scope

**C-02's remaining scope is DSH-AC-05 — see §Acceptance criteria gap above.** It was
listed here as two prose bullets while the spec said `Done`, which is what made the
contradiction easy to miss. It is no longer residual: it is the reason the status is
`Verification`.

Also open: `F-C02` (inactive variants still render on the PDP) and `F-C03`
(free-shipping copy vs. the actual flat **$5** charge —
`CHECKOUT_SHIPPING_IN_CENTS = 500`), per `docs/planning/BATCH-EXECUTION.md` §7.
Neither was part of DSH-AC-01…08. `C-03`/`C-04` remain ISS-175.

### Tracker note

This document still carries no GitHub reference. A **placeholder is not a numbered
reference**: `- **GitHub**: #<n>` is illustrative only, and the parser needs a real
number (`- **GitHub**: #123`). Until one exists, the line stays absent and the spec
stays unlinked.

That absence is why `sync-issue-state.ts` never reported this spec while it said
`Ready` after shipping. The script now names unlinked Done specs by ID rather than
skipping them silently, so this state is visible instead of invisible — but the
durable fix is a real issue number.
