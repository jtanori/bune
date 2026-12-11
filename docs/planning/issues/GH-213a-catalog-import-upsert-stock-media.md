# GH-213a — Import upsert, delta stock, and media/option updates

- **Parent issue:** [#213](https://github.com/jtanori/com/issues/213)
- **Status:** Implemented (pending final verification)
- **Depends on:** the create-only v1 merged in `c63f156`
- **Unblocks:** GH-213b (presigned transport) and GH-213c (background jobs), which
  reuse the classification and apply-plan code this track introduces.
- **Record:** GitHub #213 is the system of record (ADR-037). This file is
  implementation scratch while #213 is open.

## 1. Outcome

An admin with `catalog:manage` can import a catalog that **updates existing
products** as well as creates new ones. The import classifies every product row
as `create` or `update`, reconciles variants by SKU, applies `stockMode=set` or
`stockMode=delta`, and updates product images, metadata, and customization
options without silently ignoring a field.

The synchronous path stays all-or-nothing. A preview is still read-only, and a
commit is one transaction. The difference is that "already exists" is no longer
an error; it is a classified update with an explicit deactivation list.

## 2. What v1 actually does (verified)

| Concern          | Current behavior                                                                                                                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Classification   | `validateParsedCatalog` rejects any existing product slug or variant SKU (`create-only import`). It performs no create/update split.                                                                                                                |
| Commit           | `commitCatalogImport` loops validated products and calls `catalogService.createProduct(entry.input, tx)`. It never calls `updateProduct`.                                                                                                           |
| Product update   | `catalogService.updateProduct` starts its own transaction, does not accept an outer transaction, does not write `metadata`, and does not reconcile `product_images`.                                                                                |
| Variant update   | Existing variants are matched by database `id`; the import has no ids. `options` is not updated on an existing variant. A newly inserted variant is **not** added to `existingVariantIds`, so the omission pass can deactivate it in the same call. |
| Variant creation | `CreateProductSchema.variants` has no `isActive`; `createProduct` inserts the database default (`true`) and drops an imported inactive state.                                                                                                       |
| Stock            | Only new variants get `initialStock` through `createProduct`. Existing variants never change stock.                                                                                                                                                 |
| Stock safety     | `inventoryService.adjustStock` clamps total/available at zero and never checks `reservedStock` or locks the row.                                                                                                                                    |
| Images           | Imported images are written only by `createProduct`. `updateProduct` leaves existing images untouched.                                                                                                                                              |
| Options          | `updateProduct` updates options and values by id; omitted options/values are left intact so carts keep resolving. The import has no name-to-id mapping.                                                                                             |
| Replay           | The commit audit row (`catalog.import.commit`) is keyed by actor + file hash + format + preview `jti`. A retry of the same preview returns the stored counts.                                                                                       |
| Preview token    | Binds actor, file hash, format, and `jti`; it does **not** bind the create/update plan, so a database change between preview and commit is not detected.                                                                                            |

The v1 plan's `catalog_import_commits` table and `plan_hash` were not shipped.
This track keeps the durable audit row as the replay ledger and adds a **plan
hash** to the signed token so an upsert cannot silently change shape between
preview and commit.

## 3. Decisions locked for this track

| #   | Decision                 | Choice                                                                                                                                                                                       | Reason                                                                                                           |
| --- | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| 1   | Matching keys            | Product `slug` (trimmed, lowercased); variant `SKU` (trimmed, matched case-insensitively).                                                                                                   | Both are unique in the schema; case-insensitive SKU matching prevents a case-only edit from creating a twin.     |
| 2   | Stored SKU               | Keep the canonical SKU from the existing row on update; a case-only file value is not written.                                                                                               | SKUs are stable identifiers; changing case is noise, not a data change.                                          |
| 3   | Actions                  | `create`, `update`, `skip` (no field changed), `conflict`. A conflict aborts the whole commit.                                                                                               | Matches the v1 all-or-nothing contract.                                                                          |
| 4   | Update scope             | Only products present in the file are touched. A file is a complete document for each product it contains.                                                                                   | Prevents a partial file from deactivating the rest of the catalog.                                               |
| 5   | Variant reconciliation   | Full replacement per updated product, same as the edit form: omitted existing variants are **deactivated, never deleted**.                                                                   | Preserves order/cart/bookings references. The preview lists every deactivation and commit requires confirmation. |
| 6   | Product field presence   | JSON: an absent key preserves the stored value; `null` or `""` clears it. CSV: an absent column preserves; a present blank cell clears.                                                      | Partial updates are safe, and a spreadsheet can still clear a value.                                             |
| 7   | Required fields          | `slug`, `title`, and at least one variant; each variant needs `name`, `sku`, `priceInCents`/`price`.                                                                                         | A missing key field is an error, not a silent preserve.                                                          |
| 8   | Optional scalar presence | `description`, `categorySlug`, `productType`, `attributes`, `metadata`, `images`, `options`, variant `currency`, `options`, `compareAtPrice`, `weightGrams`, `dimensions` follow decision 6. | A missing currency must not silently rewrite an existing EUR variant to USD.                                     |
| 9   | `isActive`               | Supported on create and update. Absent on an existing variant preserves it; explicit `false` deactivates; explicit `true` reactivates.                                                       | The edit form already exposes this state.                                                                        |
| 10  | `isArchived`             | Not an import field. Updates preserve the stored value. A file that supplies it is rejected with a row error.                                                                                | Import must never unarchive a product implicitly.                                                                |
| 11  | Stock                    | `stockMode=set` sets an absolute target; `stockMode=delta` applies a signed adjustment. A supplied stock without a mode means `set`.                                                         | `set` is the common spreadsheet case; `delta` is explicit and auditable.                                         |
| 12  | Stock omission           | No stock field on an existing variant preserves stock. A new variant defaults to `0` unless stock is supplied.                                                                               | A price-only update must not zero inventory.                                                                     |
| 13  | Stock floor              | Neither mode may leave `totalStock < reservedStock`. `set` requires a non-negative target. `delta` may be negative.                                                                          | Reserved units belong to unpaid orders and must not be sold twice.                                               |
| 14  | Images                   | When `images` is present, the product's image rows are replaced (delete + insert). `[]` clears. Absent preserves. Object storage is never touched.                                           | No foreign keys reference `product_images`; deleting rows is safe. Imported URLs are not owned storage objects.  |
| 15  | Options                  | Match options by trimmed name and values by trimmed value. Update/insert; never delete an omitted option or value.                                                                           | `cart_items.selected_options` stores option/value ids; deletion would break in-flight carts.                     |
| 16  | Option type changes      | A change that leaves incompatible existing values (for example `select` → `text` with values) is a row error.                                                                                | The schema requires text options to have no values; silently retaining values would produce an invalid catalog.  |
| 17  | Metadata                 | Supported. Absent preserves; an explicit object replaces.                                                                                                                                    | The v1 contract accepts metadata; ignoring it is drift.                                                          |
| 18  | Category                 | `categorySlug` must resolve; absent preserves; explicit empty clears.                                                                                                                        | Same presence rule as other optional fields.                                                                     |
| 19  | Plan binding             | The preview token carries a `planHash` over the classification, target ids, stock plan, image mode, and deactivation set.                                                                    | Detects a concurrent create/update/delete that would make the confirmed preview wrong.                           |
| 20  | Replay                   | The same preview `jti` returns the stored audit counts and applies nothing. A fresh preview is a new import and may apply a delta again.                                                     | Delta safety depends on the preview identity, not the file hash alone.                                           |
| 21  | Lock order               | Sort products by slug, variants by SKU, and inventory rows by variant id before writing.                                                                                                     | Deterministic lock order prevents two imports from deadlocking.                                                  |
| 22  | RBAC                     | `catalog:manage` for all imports; `inventory:manage` when the plan creates inventory rows or changes stock.                                                                                  | Least privilege without inventing a new role.                                                                    |

## 4. Data contract additions

### 4.1 CSV/TSV

Add these optional variant columns:

| Column      | Values                            | Notes                                                            |
| ----------- | --------------------------------- | ---------------------------------------------------------------- |
| `stockMode` | `set` or `delta`                  | Required when `stock` is present and the intent is a delta.      |
| `isActive`  | `true` / `false` (also `1` / `0`) | Absent preserves an existing variant; defaults `true` on create. |

`stock` / `quantity` / `initialStock` already exist. `metadata`, `images`, and
`optionDefinitions` already exist. No header rename.

### 4.2 JSON / NDJSON variant

```json
{
  "sku": "SHIRT-S",
  "name": "Small",
  "priceInCents": 4900,
  "currency": "USD",
  "stock": 10,
  "stockMode": "set",
  "isActive": true,
  "options": { "size": "S" }
}
```

`initialStock` remains an alias for `stock` on create. `stockMode` is ignored on
create (a new variant starts at the supplied value) and `delta` on a new variant
is a row error.

### 4.3 Presence matrix

| Input shape | Field absent             | Field present, empty/null           | Field present, value |
| ----------- | ------------------------ | ----------------------------------- | -------------------- |
| CSV/TSV     | Column not in the header | Blank cell (optional field)         | Parsed value         |
| JSON/NDJSON | Key not in the object    | `null` (or `""` for text/JSON text) | Parsed value         |

- CSV product columns are shared by every row of the product group. A blank cell
  clears that optional product field for the group; a header that is absent
  preserves it.
- JSON `images: []`, `options: []`, `attributes: {}`, and `metadata: {}` clear
  those fields.
- `categorySlug: null` or a blank CSV category cell clears the category.
- `description: null` or a blank CSV description clears it.
- `productType: null`/blank is an error (there is no null product type).
- Variant `currency: null`/blank is an error when the column/key is present;
  absent preserves.

The parser must track presence explicitly. Do not keep using `{}`/`[]` defaults
for a missing field, because that would clear an existing product.

## 5. Classification and plan

### 5.1 Classification matrix

| Product slug      | Variant SKU                              | Action / result                                      |
| ----------------- | ---------------------------------------- | ---------------------------------------------------- |
| new               | all new                                  | `create`                                             |
| existing          | matches a variant on the same product    | `update` (variant update)                            |
| existing          | new                                      | `update` (add variant to the existing product)       |
| new               | matches any existing variant             | `conflict` — SKU belongs to another product          |
| existing          | matches a variant on a different product | `conflict` — SKU belongs to another product          |
| duplicate in file | —                                        | `conflict` (existing duplicate-slug/SKU rule)        |
| existing          | no field or stock changed                | `skip` (still reconciled; deactivations still apply) |

A case-only SKU difference on the same product is an update to the existing
variant, not a new variant.

### 5.2 Plan shape

Create `src/modules/catalog/import/plan.ts`:

```ts
export type ImportAction = "create" | "update" | "skip";

export interface StockPlan {
  sku: string;
  variantId: string | null; // null for a new variant
  mode: "set" | "delta" | "none";
  value: number | null;
}

export interface ProductPlan {
  row: number;
  slug: string;
  action: ImportAction;
  productId: string | null;
  input: CreateProductInput | UpdateProductInput;
  deactivateVariantIds: string[];
  stock: StockPlan[];
  images: "preserve" | "replace";
  optionCounts: { updated: number; inserted: number; retained: number };
}

export interface ImportPlan {
  products: ProductPlan[];
  hasStockChanges: boolean;
  requiresInventoryCapability: boolean;
}

export function hashPlan(plan: ImportPlan): string;
```

`hashPlan` hashes a stable JSON projection only: action, product id, slug,
variant ids/SKUs, stock mode/value, deactivation ids, image mode, and option
names/values. It must not include timestamps, current stock totals, or issue
messages.

The preview and the commit must call the **same** classifier. Extract the
current validation loop in `validateParsedCatalog` into:

```ts
classifyCatalog(
  parsed,
  { mode: "create-only" | "upsert", limits?: Partial<ImportLimits> },
): Promise<{
  plan: ImportPlan;
  issues: ImportIssue[];
  summary: ImportSummary;
}>;
```

The `limits` object is optional here and defaults to the shipped 5k sync caps;
GH-213c supplies the background limits without forking the classifier.

`validateParsedCatalog` becomes a thin wrapper for compatibility. The preview
uses `mode: "upsert"` and returns `planHash`. The commit recomputes the plan
inside the transaction and compares hashes before writing.

## 6. Implementation phases

### Phase 1 — presence-aware parser and contract

Files:

- `src/modules/catalog/import/types.ts`
- `src/modules/catalog/import/parser.ts`
- `src/modules/catalog/import/contract.ts`

Changes:

1. Replace defaulted `RawProduct`/`RawVariant` fields with optional fields plus
   a `provided` set (or explicit `has*` flags) for every optional field.
2. Parse `stockMode` and `isActive` for CSV and JSON. Validate the enum and the
   stock/mode pairing. Allow a negative `stock` only for `delta`.
3. Parse `metadata` and `images` presence; distinguish absent from `{}`/`[]`.
4. Keep the existing structural budgets (5,000 rows/200 columns, 5,000 JSON
   products, 5,000 variants, 200 diagnostics, 10,000 NDJSON lines) unchanged.
5. Extend `ImportIssue` with an optional machine-readable `code`:
   `sku_conflict`, `slug_conflict`, `stock_below_reserved`,
   `stock_mode_invalid`, `option_type_conflict`, `unknown_category`,
   `product_not_found` (internal), `preview_stale`.
6. Extend `ImportPreview`:
   ```ts
   summary: {
     products: number;
     variants: number;
     errors: number;
     create: number;
     update: number;
     skip: number;
     deactivate: number;
   }
   planHash: string;
   requiresInventoryCapability: boolean;
   mode: "sync" | "job";
   products: Array<{ row; slug; title; variants; action; deactivates: number }>;
   deactivations: Array<{ row; slug; sku; variantId }>;
   ```
7. Extend `ImportCommitResult`:
   ```ts
   createdProducts; updatedProducts; skippedProducts;
   createdVariants; updatedVariants; deactivatedVariants;
   stockChanges; replayed?;
   ```
   Keep the old `createdProducts`/`createdVariants` names so the existing UI
   keeps compiling.

### Phase 2 — schema and catalog service

Files:

- `src/modules/catalog/types.ts`
- `src/modules/catalog/service.ts`

Changes:

1. `CreateProductSchema.variants`: add `isActive: z.boolean().default(true)`.
2. `CreateProductSchema` variant: keep `options` (already present).
3. `UpdateProductSchema`:
   - `isArchived` → optional (the service preserves the stored value when absent).
   - add `metadata: z.record(z.string(), z.unknown()).optional()`.
   - add `images: ...optional()` (same shape as create).
   - add `options` to each variant (optional; absent preserves).
   - keep `initialStock` for new variants.
4. `createProduct`:
   - insert `isActive: variantInput.isActive` and `options: variantInput.options`.
5. `updateProduct(id, rawInput, transaction?)`:
   - accept an optional outer transaction; do not nest.
   - select the existing product `FOR UPDATE` to serialize concurrent imports.
   - preserve `isArchived` and `metadata` when absent.
   - write `metadata` and `images` when present.
   - update an existing variant's `options` when present.
   - insert new variants with `isActive` and `options`.
   - **fix**: add each inserted variant id to `existingVariantIds` before the
     omission/deactivation pass.
   - replace images only when `input.images !== undefined`:
     ```ts
     await tx.delete(productImages).where(eq(productImages.productId, id));
     if (input.images.length) await tx.insert(productImages).values(...);
     ```
     Do not call `storageService.deleteFile` for replaced rows.
6. `updateProduct` option reconciliation:
   - The import mapping supplies existing option ids and value ids by name.
   - Omitted options/values remain (no delete).
   - Reject an incompatible type change before the transaction (see Phase 3).
7. Add a `metadata` update test to the existing admin edit path so the new
   optional field does not regress the form.

### Phase 3 — classifier and mapping

Files:

- new `src/modules/catalog/import/plan.ts`
- `src/modules/catalog/import/validation.ts`
- new `src/modules/catalog/import/mapping.ts` (or keep mapping in `plan.ts`)

Changes:

1. Load existing products in chunks by lowercased slug:
   - product id, slug, title, description, category id, product type,
     `isArchived`, `metadata`, `attributes`.
2. Load existing variants for those products:
   - id, product id, sku, name, price, currency, compare-at, weight,
     dimensions, options, `isActive`.
3. Load existing option definitions and values for those products.
4. Load existing inventory rows for the matched variants.
5. Classify each file product. Build a `CreateProductInput` for `create` and an
   `UpdateProductInput` for `update`, merging absent fields from the existing
   row.
   - Keep a pure `classifyProduct(parsedProduct, existingSnapshot)` helper so the
     matrix and presence rules are unit-testable without a database. The DB
     loader supplies `existingSnapshot`; the helper does not query.
6. For updates:
   - Map existing variants by case-insensitive SKU and attach their ids.
   - New SKUs have no id and carry `initialStock` (default 0).
   - Omitted existing variants go into `deactivateVariantIds`.
   - Map options by trimmed name and values by trimmed value; attach ids.
   - Build `stock: StockPlan[]` for existing variants only.
   - Set `images: "replace"` when the file provides images, otherwise
     `"preserve"`.
7. Reject:
   - SKU on a different product;
   - a file product whose slug maps to an existing product but whose file
     variant SKU maps to a variant on another product;
   - `isArchived` in the input;
   - `delta` stock on a new variant;
   - `set` with a negative target;
   - stock without a valid mode (supply `set` when omitted);
   - an option type change that conflicts with retained values;
   - unknown category slug;
   - duplicate slugs/SKUs (existing rules).
8. Validate the mapped create/update input with the existing Zod schemas and
   merge their issues into the row report.
9. Compute `hashPlan` and `requiresInventoryCapability`.

### Phase 4 — inventory service

File: `src/modules/inventory/service.ts`

Changes:

1. Add `StockBelowReservedError` (`code: "stock_below_reserved"`), carrying the
   variant id and the requested/ reserved values for a safe message.
2. Add `setStock(variantId, target, tx?)`:
   - `SELECT ... FOR UPDATE` the inventory row.
   - If missing, insert a zero row (or return `not_found` if the variant does
     not exist).
   - Reject `target < reservedStock`.
   - Write `totalStock = target`, `availableStock = target - reservedStock`.
3. Make `adjustStock(variantId, delta, tx?)`:
   - `SELECT ... FOR UPDATE`.
   - Compute `nextTotal = totalStock + delta`.
   - Reject `nextTotal < reservedStock` (instead of clamping to zero).
   - Write `totalStock = nextTotal`, `availableStock = nextTotal - reservedStock`.
   - Keep the existing call signature.
4. Update the two callers to map `stock_below_reserved` to a 409/validation
   message: `src/app/actions/commerce.ts` and
   `src/app/api/v1/admin/inventory/[variantId]/adjust/route.ts`.
5. Add an invariant test for `releaseReservation`/`commitStock`: after each,
   `availableStock === totalStock - reservedStock`, and reserved never goes
   negative.
6. Keep lock ordering deterministic: `setStock`/`adjustStock` are called after
   the product row lock, and variants are processed in SKU order.

### Phase 5 — commit and replay

Files:

- `src/modules/catalog/import/service.ts`
- new `src/modules/catalog/import/apply.ts`
- `src/modules/catalog/import/preview-token.ts`
- `src/app/api/v1/admin/products/import/route.ts`

Changes:

0. Extract `applyProductPlan(plan, tx)` into `src/modules/catalog/import/apply.ts`.
   It applies one classified product and returns its counts. The sync commit
   loops it in one transaction; GH-213c calls the same function per batch
   instead of forking the write path.

1. `createPreviewToken` adds `planHash` and a token version (for example `v: 2`).
   Old tokens without a version are rejected with `preview_required`.
2. `previewCatalogImport` returns the plan hash, summary, classifications, and
   deactivations.
3. The preview route checks `requiresInventoryCapability` and calls
   `requireCapability(user, "inventory:manage")` when true.
4. `commitCatalogImport`:
   - parse and classify **inside** the transaction;
   - for every slug that already exists, `SELECT … FOR UPDATE` the product row
     as part of the classification snapshot, so a concurrent update/deactivate
     cannot change the plan under the commit;
   - creates cannot lock a row that does not exist yet; rely on the unique
     slug/SKU constraints and roll back on `23505`;
   - recompute `hashPlan` and compare with the token's `planHash`; on mismatch
     return `{ ok: false, issues: [{ code: "preview_stale", ... }] }` with zero
     writes;
   - apply products in slug order:
     - create: `catalogService.createProduct(input, tx)`;
     - update: `catalogService.updateProduct(productId, input, tx)`, then apply
       `stock` plans for existing variants in SKU order;
   - count created/updated/skipped products and variants, deactivations, and
     stock changes;
   - write one `catalog.import.commit` audit row with `fileHash`, `format`,
     `previewId`, `planHash`, and the counts. Never write row content.
5. `findCommittedImport` returns the extended counts from the audit row.
6. The commit route requires `confirmDeactivations=1` when the preview has
   deactivations. The preview summary includes the count; the UI must show the
   list.
7. The token's `planHash` is checked before any write. A replay of the same
   `jti` returns the stored counts without re-applying a delta.

### Phase 6 — UI

Files:

- `src/components/catalog/catalog-import-wizard.tsx`
- `src/modules/catalog/import/client.ts`
- `src/modules/catalog/import/contract.ts`
- `messages/en.json`, `messages/es-MX.json`

Changes:

1. Show `create` / `update` / `skip` counts and the deactivation list in the
   preview. The list shows product slug and SKU; do not show prices.
2. Disable **Import products** until the preview is `ok` and the selected file
   still matches the preview.
3. Add a confirmation dialog when `deactivations.length > 0`; its acknowledgement
   sets `confirmDeactivations=1`.
4. Label a replay with the stored historical counts (existing behavior).
5. Show `stockChanges` in the success summary.
6. Keep the file input exception documented in the component manifest; no new
   component is required. If a deactivation list becomes a reusable component,
   register it in `src/components/ui/manifest.ts` and regenerate the catalog.

### Phase 7 — docs and evidence

- `docs/domains/catalog-inventory.md`: import upsert keys, presence rules,
  deactivation semantics, stock modes, image replacement, option retention.
- `docs/specs/ADMIN_SPEC.md`: the import action and the deactivation
  confirmation.
- `docs/specs/PAGES_SPEC.md`: the import screen's update/deactivation states.
- `docs/planning/issues/GH-213-product-catalog-import.md`: link this plan and
  record that v1's `catalog_import_commits` table was not shipped.
- Evidence: preview JSON with create/update/deactivation counts, commit log,
  audit row, focused test output.

## 7. Edge cases

| Case                                                    | Required behavior                                                                                           |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Existing product, file adds SKU B and omits A           | Preview shows A deactivation; commit deactivates A and inserts B.                                           |
| Existing product, file repeats all SKUs                 | No deactivation; stock applied per mode.                                                                    |
| Existing product, file has a new SKU on another product | Conflict, zero writes.                                                                                      |
| Existing SKU, file product slug differs                 | Conflict, zero writes.                                                                                      |
| Case-only SKU change on the same product                | Update the existing variant; keep the stored SKU.                                                           |
| DB already has two SKUs that differ only by case        | Conflict; do not guess which variant the row means.                                                         |
| Currency column absent on an existing EUR variant       | Preserve EUR; do not default to USD.                                                                        |
| Stock column absent on a price-only update              | Preserve stock.                                                                                             |
| `stock=0`, `stockMode=set`                              | Set total 0 only if reserved is 0; otherwise `stock_below_reserved`.                                        |
| `stock=-5`, `stockMode=delta` with reserved 0           | Reject because total would go below zero? `delta` may go to 0; a negative result is `stock_below_reserved`. |
| `stockMode=delta` on a new variant                      | Row error.                                                                                                  |
| `isActive=false` on a new variant                       | Insert inactive; do not let the DB default reactivate it.                                                   |
| Omitted variant with stock reservations                 | Deactivate it; stock stays reserved for existing orders; checkout rejects it.                               |
| Images provided as `[]`                                 | Delete image rows; do not delete storage objects.                                                           |
| Image URL points at an uploaded object key              | Replace the row only; leave the object for the image lifecycle.                                             |
| Option name changed                                     | Treated as a new option; the old option and values remain (retained).                                       |
| Option type `select` → `text` with existing values      | Row error; remove/convert the values in the edit UI first.                                                  |
| Option value removed from the file                      | Retained; preview reports the retained count.                                                               |
| Concurrent import updates the same product              | Product row lock serializes; the later commit re-classifies and may return `preview_stale`.                 |
| Two imports update products in opposite order           | Slug/SKU/id sort order prevents deadlocks.                                                                  |
| Stock changes between preview and commit                | `set` is stable; `delta` applies to the current total under the row lock.                                   |
| DB product deleted between preview and commit           | Re-classification returns `product_not_found`/`preview_stale`; zero writes.                                 |
| Commit retry after a lost response                      | Same `jti` returns the audit counts; no second delta.                                                       |
| Intentional re-import of the same bytes                 | New preview = new `jti`; delta applies again. The UI warns.                                                 |

## 8. Test matrix

| Layer       | Test                                                     | Asserts                                                                                                                                                                                                                                             |
| ----------- | -------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | `tests/unit/catalog-import-parser.test.ts` (extend)      | `stockMode`, negative delta, `isActive`, presence vs blank, metadata/images presence, invalid mode.                                                                                                                                                 |
| Unit        | new `tests/unit/catalog-import-plan.test.ts`             | Classification matrix, case-insensitive SKU, plan hash stability, option type conflict, deactivation list.                                                                                                                                          |
| Unit        | new `tests/unit/inventory-stock-safety.test.ts`          | `setStock`/`adjustStock` lock and reject below reserved; available invariant; release/commit invariant.                                                                                                                                             |
| Integration | `tests/integration/catalog-import.test.ts` (extend)      | Update scalars; preserve `isArchived`; metadata update; add variant; deactivate omitted; SKU conflict; stock set/delta; replay no double delta; fresh preview re-applies; images replace/clear/preserve; options update/retain; audit counts; RBAC. |
| Integration | `tests/integration/admin-actions.test.ts` (extend)       | Collaborator/anonymous denied; stock-only update needs `inventory:manage`.                                                                                                                                                                          |
| Integration | `tests/integration/catalog.test.ts` (extend)             | `updateProduct` accepts a transaction; new variant is not deactivated in the same call; images/metadata update.                                                                                                                                     |
| E2E         | `tests/e2e/admin-product-import.spec.ts` (extend)        | Preview shows update/deactivation; confirmation required; commit updates the product; stock change visible in admin inventory.                                                                                                                      |
| Static      | `npm run typecheck`, `npm run lint`, design-system audit | Types, lint, no new component debt.                                                                                                                                                                                                                 |

Focused commands:

```bash
npx vitest run tests/unit/catalog-import-parser.test.ts tests/unit/catalog-import-plan.test.ts tests/unit/inventory-stock-safety.test.ts
npx vitest run tests/integration/catalog-import.test.ts tests/integration/catalog.test.ts tests/integration/admin-actions.test.ts
npx playwright test tests/e2e/admin-product-import.spec.ts
npm run typecheck && npm run lint
```

Final gate: `npm run verify` once the PR is otherwise clean (CI's full gate is
the authoritative run).

## 9. Security

- `catalog:manage` is re-checked on preview and commit, not just the page.
- `inventory:manage` is required when the plan creates inventory rows or changes
  stock. A role with catalog but not inventory cannot move stock through import.
- The signed token binds actor, file hash, format, `jti`, and `planHash`; a
  commit cannot apply a different plan than the one previewed.
- Audit rows contain counts and hashes only; no prices, descriptions, or row
  content.
- Deactivated variants remain addressable; checkout/cart must reject them with
  `variant_unavailable`. Add the existing cart-deactivation integration test to
  this track's suite.
- Image replacement never deletes storage objects; an operator's object
  lifecycle owns those bytes.

## 10. Rollout and rollback

- **One expand migration:** `0021_product_variant_sku_lower_unique.sql` adds a
  unique index on `lower(sku)` so case-insensitive matching is enforced under
  concurrency. Run the duplicate preflight in
  `docs/guides/DATABASE-MIGRATIONS.md` before applying it; resolve any case-only
  twins by changing one stored SKU. The index is additive and does not rewrite
  rows.
- Expand the import route's behavior; no feature flag. The old create-only
  behavior remains for a file whose slugs/SKUs are all new.
- Old preview tokens (without `v: 2`/`planHash`) are rejected; a user re-previews.
  This is a one-time deploy boundary, not a data migration.
- Rollback is redeploying the previous code. Imported updates are normal product
  rows; an operator can correct them with the edit form. Deactivations can be
  reversed by re-importing an `isActive=true` row or editing the product.
- A delta import is not automatically reversible. The audit row records the
  counts, not per-variant deltas; operators must review inventory before a
  corrective import.

## 11. Definition of done

- `IMP-UP-AC-01`: A file with an existing slug and matching SKUs previews as
  `update` and commits without creating a duplicate product.
- `IMP-UP-AC-02`: A new SKU on an existing product adds the variant; an omitted
  existing variant is deactivated and listed in the preview.
- `IMP-UP-AC-03`: A SKU that belongs to another product is a conflict and the
  commit writes nothing.
- `IMP-UP-AC-04`: `stockMode=set` and `stockMode=delta` produce the expected
  total/available values under a row lock; a result below reserved is rejected
  with no writes.
- `IMP-UP-AC-05`: Replaying the same preview does not apply a delta twice; a
  fresh preview starts a new import.
- `IMP-UP-AC-06`: Images and metadata update when present and are preserved when
  absent; `[]`/`{}` clears them.
- `IMP-UP-AC-07`: Options/values update or insert by name/value; omitted
  options/values are retained; an incompatible type change is a row error.
- `IMP-UP-AC-08`: `isArchived` is preserved and cannot be changed by import.
- `IMP-UP-AC-09`: `catalog:manage` is required; `inventory:manage` is required
  for inventory writes.
- `IMP-UP-AC-10`: The preview lists every deactivation and commit requires an
  explicit confirmation.
- `IMP-UP-AC-11`: The plan hash rejects a changed database state with
  `preview_stale` and zero writes.
- `IMP-UP-AC-12`: Focused tests, typecheck, lint, and the import E2E pass; the
  CI full gate is green on the final commit.

## 12. Implementation addendum (2026-12-11)

Shipped on `feat/iss-213a-import-upsert` (issue #225). Deviations and decisions
made during implementation:

- **Actions:** `create` and `update` are emitted. The optional `skip` action is
  not emitted yet; an existing product is classified as `update` even when the
  data is unchanged. This avoids a fragile no-op comparison and still satisfies
  the stated acceptance criteria.
- **`options: []`:** retains existing options; it does not clear them. Stored
  option/value ids are preserved for in-flight carts. Omitted options and values
  are retained. A text/checkbox type change that would leave retained values is
  a row error.
- **Blank stock:** a blank CSV stock cell or absent JSON stock field means “no
  stock change.” Use `0` to set zero. A supplied stock without a mode means
  `set`; `delta` is rejected on a new variant.
- **SKU uniqueness:** migration `0021_product_variant_sku_lower_unique.sql`
  adds a unique index on `lower(sku)`. The release preflight must reject existing
  case-only duplicates before applying it. Stored SKUs remain canonical; a
  case-only file value updates the existing variant.
- **Plan hash:** the token is version 2 and binds `planHash` plus
  `requiresInventory`. The plan hash includes an `existingVersion` built from
  the product/variant/option/value `updatedAt` and the image rows, so a
  concurrent admin edit returns `preview_stale`.
- **Commit locking:** the commit re-runs classification inside the transaction
  and `SELECT … FOR UPDATE`s existing product rows. The admin edit path locks the
  same row first, so the two paths serialize; a changed plan returns
  `preview_stale` instead of overwriting the concurrent edit.
- **Capability:** preview and commit require `inventory:manage` when the plan
  creates inventory rows or changes stock, in addition to `catalog:manage`.
- **Images:** a supplied image set replaces rows; `[]` clears; absent preserves.
  Import never deletes storage objects.
- **Stock safety:** `inventoryService.setStock` and `adjustStock` open their own
  transaction when no transaction is supplied, lock the row through the write,
  and reject a total below `reservedStock`. The classifier also rejects a
  `set`/`delta` target below reserved before writing; a race-time failure maps
  to `stock_below_reserved` instead of a generic commit error. The admin
  action/API map that error to a 409/visible message.
- **Post-review hardening:** blank CSV stock means preserve (not set zero);
  JSON `null` stock is a row error; an explicit `set` is always applied even when
  it equals the current total; already-inactive omitted variants are not listed
  or rewritten; duplicate option names in the file are rejected; metadata depth
  is bounded before plan hashing; stock totals are range-checked against the
  PostgreSQL integer limit; image URLs must be HTTP(S), `altText` ≤255, and a
  product ≤10 images; SKUs are trimmed on write; an omitted description is not
  revalidated (the updater preserves it); and product advisory locks are taken
  before row/image work so gallery upload/delete cannot deadlock with import.
- **Tests:** parser presence/stock, classifier/upsert, catalog update, inventory
  reserved-floor, plan-hash stale, delta replay, SKU conflict, stock range,
  duplicate options, and the two import E2E flows (create and deactivation
  confirmation) pass locally.

## 13. Service/tooling plan

- **App:** Next.js dev server or the Playwright-managed server.
- **Database:** local Postgres 16 from `docker compose up -d`; `npm run db:migrate`
  and the standard seed. Do not reset an unverified database.
- **Storage:** not required for this track (images are URLs); MinIO is used by
  GH-213b.
- **Jobs:** not required for this track.
- **Verification:** run the focused commands above; run `npm run verify` once at
  the end. Serialize `verify.sh` with other agents (shared Docker ports and
  Playwright server).
