# GH-213 — Product catalog import (CSV/JSON) — implementation plan

> **Plan, not a status mirror.** GitHub issue [#213](https://github.com/jtanori/com/issues/213)
> is the record for scope and acceptance criteria. This file is the step-by-step
> implementation plan and is updated only while #213 is open (ADR-037).

- **Issue:** #213
- **Priority:** P1 — catalog onboarding
- **Subsystem:** `src/app/[locale]/admin/products`, `src/app/actions/admin.ts`,
  `src/modules/catalog`, `src/app/api/v1/admin`, tests, catalog docs
- **Depends on:** none. Uses the existing catalog service, RBAC, audit, and storage.
- **Blocks:** fast catalog onboarding; the dashboard audit's ISS-173 roadmap item.

## 1. Outcome

An admin with `catalog:manage` can upload a product catalog as CSV, TSV, JSON, or
NDJSON, see a **dry-run** with row-level errors and duplicate classification, then
commit it. The commit is idempotent, all-or-nothing for the synchronous path, and
never bypasses `catalogService` or the inventory service.

## 2. Decisions locked for v1

| Decision               | Choice                                                                                                                            | Reason                                                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Formats                | CSV, TSV, JSON array, NDJSON                                                                                                      | Practical, no new dependency; XLSX/remote URLs are explicit follow-ups.                                                 |
| Parser                 | Hand-written RFC 4180 CSV/TSV parser + `JSON.parse`                                                                               | `package.json` has no CSV parser; AGENTS requires an ADR for a new dependency.                                          |
| CSV shape              | **One row per variant**, product columns repeated, JSON columns for `attributes`, `variantOptions`, `images`, `optionDefinitions` | Keeps the common case flat and deterministic; groups rows by `slug`.                                                    |
| JSON shape             | Array of product objects with nested `variants`, `options`, `images`                                                              | Zero-dependency, natural nesting.                                                                                       |
| Upsert keys            | `product.slug` and `variant.sku`                                                                                                  | Both are unique in the schema. SKU is global.                                                                           |
| Duplicate handling     | Validate the whole file first; any conflict aborts the commit                                                                     | No half-written catalog.                                                                                                |
| Commit atomicity       | One transaction for synchronous imports                                                                                           | Zero partial writes. Large files use the job path.                                                                      |
| Synchronous processing | Up to 5,000 records / 10 MB in one transaction                                                                                    | Matches IMP-AC-08; one bounded transaction, statement timeout, advisory lock.                                           |
| Hard cap               | Reject only above 5,000 rows or 10 MB; the background job is a follow-up                                                          | Larger files are rejected, not silently partial; IMP-AC-08 allows this.                                                 |
| Update scope           | Product/variant scalars + stock; **image/option changes on existing products are row errors**                                     | `updateProduct` does not update media/options today; do not silently ignore. A follow-up can extend it.                 |
| Variant reconciliation | Import updates are **full-replacement** like the edit form: omitted variants are deactivated (never deleted)                      | Matches IMP-AC-07; the dry-run lists every deactivation so adding B without A is explicit, not silent.                  |
| Stock                  | Explicit `stockMode=set` or `stockMode=delta`; `set` computes a delta under a row lock                                            | Reuses `inventoryService.adjustStock` semantics; new variants use `initialStock`.                                       |
| Transport              | Presigned S3/MinIO **POST policy** (0–10 MB content-length-range), then JSON `{objectKey}` to `.../import?mode=preview/commit`    | Vercel's 4.5 MB function request limit is below the 10 MB issue cap; the object store and POST policy carry/enforce it. |
| Audit                  | `catalog.import.preview` and `catalog.import.commit`                                                                              | Product CRUD currently has no audit rows.                                                                               |
| Feature flag           | None; permission-gated by `catalog:manage` / `inventory:manage`                                                                   | The capability is the gate.                                                                                             |

## 3. Current code map

| Concern                  | Path                                                                                                                                                          | Notes                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Product list/entry point | `src/app/[locale]/admin/products/page.tsx`                                                                                                                    | Add the Import CTA next to “New product”.                                                                         |
| Create/update actions    | `src/app/actions/admin.ts` 47–178                                                                                                                             | Reuse the service; do not add raw inserts.                                                                        |
| Catalog service          | `src/modules/catalog/service.ts` 168–401                                                                                                                      | `createProduct` / `updateProduct`; transactions.                                                                  |
| Zod contracts            | `src/modules/catalog/types.ts` 13–190                                                                                                                         | Reuse `CreateProductSchema`/`UpdateProductSchema`; do not fork.                                                   |
| Schema                   | `src/infrastructure/db/schema.ts` 248–376                                                                                                                     | `products`, `product_variants`, `product_options`, `product_option_values`, `product_images`, `inventory_levels`. |
| Unique errors            | `src/modules/catalog/errors.ts` 19–36                                                                                                                         | `isUniqueViolation` unwraps Drizzle's cause.                                                                      |
| Inventory                | `src/modules/inventory/service.ts` 143–156                                                                                                                    | `adjustStock`; add a locked `setStock` helper if needed.                                                          |
| API envelope             | `src/app/api/v1/_lib/http.ts` 31–158                                                                                                                          | `ApiError`, `handleApi`, `parseJsonBody`; 1 MB JSON cap.                                                          |
| API auth                 | `src/app/api/v1/_lib/auth.ts`                                                                                                                                 | `requireApiUser`, `requireCapability`.                                                                            |
| Audit                    | `src/modules/authorization/owner-governance.ts` 27–95                                                                                                         | `recordAuditEvent`.                                                                                               |
| CSV precedent            | `src/modules/marketing/newsletter-csv.ts`, `src/modules/contact/service.ts` 1324–1400                                                                         | Serializers only; no parser.                                                                                      |
| Tests                    | `tests/unit/product-create-action.test.ts`, `tests/integration/catalog.test.ts`, `tests/integration/admin-actions.test.ts`, `tests/e2e/iss-202-forms.spec.ts` | Follow their patterns.                                                                                            |

## 4. Data contract

### 4.1 CSV/TSV columns

Required per row: `slug`, `title`, `sku`, `variantName`, `price` **or**
`priceInCents`, `currency`.

Optional product columns (repeated across rows): `description`, `categorySlug`,
`productType`, `attributes` (JSON), `metadata` (JSON), `optionDefinitions`
(JSON array).

Optional variant columns: `compareAtPrice` / `compareAtPriceInCents`,
`weightGrams`, `dimensions` (JSON), `variantOptions` (JSON),
`stock`, `stockMode` (`set`/`delta`), `isActive`, `images` (JSON array of
`{url, altText, sortOrder}`).

CSV rules:

- UTF-8, optional BOM stripped, LF or CRLF.
- RFC 4180 quoting: doubled quotes, embedded commas/newlines.
- Header aliases: `sku`/`SKU`, `price`/`priceInCents`, `stock`/`quantity`.
- Blank rows are skipped with a warning; a row with no `slug`/`sku` fails.
- JSON columns are parsed with `JSON.parse`; invalid JSON is a field error.

### 4.2 JSON / NDJSON shape

```json
[
  {
    "slug": "linen-shirt",
    "title": "Linen shirt",
    "description": "…",
    "categorySlug": "shirts",
    "productType": "physical",
    "attributes": { "material": "linen" },
    "metadata": { "source": "import" },
    "variants": [
      {
        "sku": "SHIRT-S",
        "name": "Small",
        "priceInCents": 4900,
        "currency": "USD",
        "stock": 10,
        "stockMode": "set",
        "options": { "size": "S" }
      }
    ],
    "options": [{ "name": "Size", "type": "select", "required": true, "values": ["S", "M", "L"] }],
    "images": [{ "url": "https://…", "altText": "…", "sortOrder": 1 }]
  }
]
```

NDJSON is one product object per line, with the same shape.

### 4.3 Mapping

- `products`: `slug`, `title`, `description`, `categoryId` (resolved from
  `categorySlug`), `productType`, `attributes`, `metadata`.
- `products.isArchived` is not an import field; updates preserve the stored
  value (never unarchive implicitly).
- Product `metadata` updates are supported (or rejected as a row error if
  deferred); they are not silently ignored.
- `product_variants`: `productId`, `sku`, `name`, `priceInCents`, `currency`,
  `compareAtPriceInCents`, `weightGrams`, `dimensionsJson`, `options`,
  `isActive`.
- `product_options` / `product_option_values`: product-level definitions.
- `product_images`: `url`, `altText`, `sortOrder`.
- `inventory_levels`: through `createProduct` for new variants; through the
  inventory service for existing variants.

## 5. Duplicate and validation algorithm

1. Parse the file into `RawRow[]` with `{rowNumber, values, errors[]}`.
2. Normalize: trim, strip BOM, collapse whitespace in keys; lowercase `slug` and
   `sku` **only for comparison**, keep the canonical value for storage.
3. Structural validation per row: required fields, kebab slug, SKU ≤100, ISO
   currency, integer cents ≥0, `http(s)` image URLs, max 10 images.
4. Group CSV/TSV rows by slug; repeated product fields must match exactly or the
   group fails (“product field conflict on rows 4 and 9”).
5. Within-file uniqueness: `sku` is unique per row; `slug` is unique across
   **product groups**, not across variant rows (the same slug repeats for each
   variant). Report both row numbers for an actual clash.
6. DB lookup in one query per chunk: existing products by slug, existing variants
   by SKU. Classify:
   - `create`: new slug + new SKU.
   - `update`: existing SKU whose product slug matches, **or an existing product
     slug with a new SKU** (adds a variant to that product).
   - `skip`: an intentionally unchanged row (optional; no write). `isActive=false`
     is **not** a skip: an existing row with `isActive=false` is an update that
     applies the inactive state. Omitted variants are deactivated by the
     full-replacement reconciliation below, never deleted.
   - `conflict`: SKU belongs to a different product, a duplicate SKU within the
     file, or an update that changes images/options (metadata updates are
     implemented, not rejected).
7. Reuse `CreateProductSchema`/`UpdateProductSchema` for field-level rules after
   mapping; merge their errors into the row report.
8. A dry-run returns `{summary, rows:[{rowNumber, action, errors[]}]}` and writes
   no catalog rows. The preview **route** records one `catalog.import.preview`
   audit row and one `catalog_import_commits` row with `status='preview'` (actor,
   file hash, plan hash, counts); the zero-write test allows those two rows and
   asserts no product/variant/image/option/inventory rows.
9. Commit runs the same validation, aborts on any error, then writes in one
   transaction.

## 6. Implementation phases

### Phase 0 — parser + fixtures

- New `src/modules/catalog/import/parser.ts`:
  - `parseCsv(text, {delimiter})`, `parseJson(text)`, `parseNdjson(text)`.
  - `detectFormat(filename, contentType)`.
  - `parseDelimited` handles RFC 4180, BOM, CRLF, quoted newlines.
- New `src/modules/catalog/import/types.ts` with `ImportRow`, `ImportError`,
  `ImportPreview`, `ImportCommitResult`.
- Fixtures under `tests/fixtures/catalog-import/`: valid.csv, valid.json,
  valid.ndjson, duplicate-sku.csv, bad-price.csv, conflict-slug.csv, bom.csv,
  quoted-newlines.csv.
- Unit tests for parser and normalization; no DB.

### Phase 1 — dry-run service

- New `src/modules/catalog/import/preview.ts`:
  - `previewProductImport({rows, actor})` performs normalization, structural
    validation, grouping, DB lookups, and classification.
  - Returns the summary and per-row errors; it writes no catalog rows.
- The preview route records one `catalog.import.preview` audit row and one
  `catalog_import_commits` preview row (status `preview`, plan hash, counts)
  after the service returns; those are the only writes performed by a preview.
- Preview is **resumable by default**: for `(actor_id, file_hash)` it looks up
  the latest run. An active `preview` returns its key and plan; a `committing`
  run is locked and the preview waits or returns `import_in_progress`; a
  `committed` run returns its key and stored counts. This recovers a lost commit
  response even after the tab closes.
- An explicit `newRun: true` (the UI's “Start a new import” action) creates a new
  preview row/key for identical bytes. Without it, preview never creates a
  second key for the same `(actor, file_hash)`.
- The preview request accepts `{objectKey, refreshKey?, newRun?}`:
  - neither → ordinary resume;
  - `refreshKey` → refresh a stale run; the key may identify a `preview`,
    `superseded`, or `committed` row for the same actor/file. A committed row
    returns its stored counts and creates no new key;
  - `newRun: true` → explicit new import, the only path that can create a key
    after a committed run.
- Stale refresh: when commit returns `preview_stale`, the UI re-previews with
  `refreshKey`. The route marks the old row `superseded` (outside the active
  partial index) and creates a new preview row/key with the refreshed plan. If
  the latest run for the pair is already `committed`, the refresh returns that
  run’s key/counts and creates **no** new key; only an explicit `newRun` starts a
  new import after a commit. The old key remains for audit but cannot commit
  (`preview_stale`/`superseded`).
- Preview-key creation is atomic and serialized with commit: a partial unique
  index on `(actor_id, file_hash)` for rows with
  `status IN ('preview','committing')`, plus `INSERT … ON CONFLICT … DO NOTHING`
  then `SELECT … FOR UPDATE` the run. An overlapping preview blocks on the
  commit row lock; when the commit finishes it sees `committed` and returns that
  run’s key/result instead of creating a new key. Concurrent previews return one
  key. Only the explicit `newRun` path can insert a new row after commit.
- New `src/modules/catalog/import/mapping.ts` maps rows to
  `CreateProductSchema`/`UpdateProductSchema` inputs.
- New `POST /api/v1/admin/products/import/upload` route:
  - `requireCapability(user, "catalog:manage")` (and `inventory:manage` for a
    stock-only file).
  - Return a short-lived presigned S3/MinIO **POST policy** and a namespaced
    object key (`imports/<actor>/<uuid>/<filename>`). The POST policy carries
    the 0–10 MB `content-length-range`, so storage enforces the cap at upload
    time; the allowlist is CSV/TSV/JSON/NDJSON content types.
  - The browser uploads the file directly to object storage with `POST`,
    bypassing Vercel's 4.5 MB function request limit. The object is private and
    expires/deletes after commit (or via lifecycle). The preview route still
    re-reads the object metadata and enforces the cap.
  - Document the bucket CORS prerequisite for browser uploads: allow the
    application origin, `POST`, and the multipart/form-data content type plus
    the `x-amz-*` form fields; expose `ETag`. Local MinIO needs the same CORS
    rule. If the app proxies the upload through its own origin instead, CORS is
    unnecessary — state which mode is used.
- New `POST /api/v1/admin/products/import?mode=preview` route:
  - Accept a small JSON body `{objectKey}` (not the file).
  - Download the object through the storage module with a bounded reader;
    verify the object's size against the 10 MB cap before parsing.
  - Return the preview JSON; map `ApiError`/`ZodError` through the standard
    envelope.
- The preview/commit flow never trusts a client-supplied size or content type;
  the route re-reads the object metadata.
- Integration test: preview writes no catalog rows (one preview audit row and
  one preview `catalog_import_commits` row are allowed); duplicate/field errors
  are exact; re-previewing the same file returns the same server-issued key.

### Phase 2 — commit service

- New `src/modules/catalog/import/commit.ts`:
  - Re-run `previewProductImport` inside the transaction (validation cannot go
    stale).
  - `db.transaction`: for each product, call `catalogService.createProduct` or
    `updateProduct` **with the outer transaction**; for existing variants, call
    a locked `setStock`/`adjustStock`; for new variants, pass `initialStock`.
  - Service changes required for the outer transaction and correct updates:
    - `createProduct(input, tx?)` / `updateProduct(input, tx?)` accept an
      optional transaction and use it instead of starting a nested one. Errors
      propagate out so a later product failure rolls back earlier writes.
    - Variant reconciliation matches IMP-AC-07 and the edit form: the import
      passes the complete variant set, and omitted existing variants are
      deactivated (never deleted). The dry-run lists each deactivation and the
      commit requires confirmation, so adding SKU B without SKU A is explicit.
      Still add inserted variant IDs to the known set before reconciliation so
      the new SKU is not deactivated as "omitted" (current code at
      `src/modules/catalog/service.ts` 285–346). Test: existing A + import only B
      deactivates A; importing A+B keeps A active and adds B.
    - Preview/commit binding: the preview returns a signed `previewToken`
      containing the file hash, object key, and the **full create/update/deactivate
      plan**. The commit revalidates inside the transaction, compares the new
      plan with the token, and aborts with `preview_stale` if any part differs.
      The check and reconciliation run in the same transaction, so the plan
      cannot change between them.
    - Deactivated variants must be rejected at checkout: `cartService`,
      `inventoryService.reserveStock`, and order creation reject a line whose
      variant is `isActive=false` (including a variant already in a cart when an
      import deactivates it) with `variant_unavailable`. The row is deactivated,
      never deleted, so carts/orders keep referential integrity. Add an
      integration test for a cart containing a variant deactivated by import.
    - Preserve `isArchived` for updates: `mapping.ts` loads the existing product
      and passes its archive state through; `UpdateProductSchema` must not
      default it back to `false`.
    - Implement `metadata` updates in `UpdateProductSchema`/`updateProduct`
      (the import contract accepts metadata). If this is deferred, reject a
      metadata change with a documented row error; do not ignore it.
    - `CreateProductSchema` variants accept an optional `isActive` (default
      true) and `createProduct` inserts it, so a newly imported inactive
      variant stays inactive instead of taking the database default. If the
      intent is product-level archiving, use `isArchived` explicitly.
  - Reject updates that try to change images/options with a row error before any
    write (v1 limitation; document it).
  - Idempotency/replay (planned, not shipped in v1): add an expand migration
    `catalog_import_commits` with a unique server-issued `idempotency_key`, `file_hash`, `actor_id`,
    `status` (`preview`/`committing`/`committed`/`superseded`), `plan_hash`,
    `counts`, `created_at`, and the partial unique index above. The preview inserts or
    resumes the row and returns its key; the key is bound to
    `(actor, file_hash)`, not to a browser tab. The commit locks the row by key
    in the **same transaction** as the stock adjustments. Retry rules:
    - `committed` + same `file_hash` → return the stored counts, no writes;
    - `committed` + different `file_hash` → reject with `idempotency_key_reused`;
    - `superseded` → reject with `preview_stale`; the operator must refresh preview;
    - a `refreshKey` against a `committed` run returns its counts and creates no
      new key; only `newRun: true` starts a new import after commit;
    - `preview` → transition to `committing`, then perform the writes;
    - `committing` (another transaction holds the row lock) → wait briefly or
      return `import_in_progress`; never apply the import twice.
      A `23505` on the active `(actor_id, file_hash)` pair at preview is handled
      by the `ON CONFLICT` select. `23505` on product slug/variant SKU remains a
      row error.
      The audit file hash alone is not replay protection.
  - Commit ordering: inside the transaction, lock the row by key and transition
    `preview → committing` first, perform the catalog/stock writes, then mark it
    `committed` with the counts as the **last** statement. The HTTP response is
    sent only after the transaction commits. A lost response retry finds
    `committed` and returns the stored counts; a rollback leaves the row in
    `preview` so the same key can be retried. A deliberate re-import of the same
    bytes creates a new preview row/key because the committed row is outside the
    partial unique index.
  - Insert one `admin_audit_log` row (`catalog.import.commit`) with actor, file
    hash, counts, and outcome, in the same transaction.
  - Return `{created, updated, skipped, errors}`; revalidate the product and
    inventory paths.
- Duplicate-safe behavior: a `23505` is classified by `isUniqueViolation` and
  turned into a row error; the transaction rolls back.
- Add `setStock` to `src/modules/inventory/service.ts` if the delta computation
  cannot be made race-safe with `adjustStock` (use `SELECT … FOR UPDATE`).
- Stock safety: `setStock`/`adjustStock` must reject a target or delta that
  would leave `totalStock < reservedStock` (for example `stock_below_reserved`).
  Releasing a reservation must keep `available = total - reserved` with
  `available <= total`. Add tests for set below reserved, delta below reserved,
  and release.
- Integration tests: create + update (including a new variant on an existing
  product), conflict → zero rows written, stock set/delta, duplicate idempotency
  key → no double delta, RBAC, audit rows, retry.

### Phase 3 — UI

- Add an **Import** button/link to
  `src/app/[locale]/admin/products/page.tsx` next to “New product”.
- New `src/app/[locale]/admin/products/import/page.tsx` (server, guard
  `catalog:manage`) and a client `product-import-wizard.tsx`:
  - File input, format hint, template download link.
  - On file select: request the presigned upload policy, `POST` the multipart
    form to object storage, then call `POST …/import?mode=preview` with
    `{objectKey}`. Preview resumes the latest run by default; if it returns
    `committed`, the wizard shows the stored result. A `preview_stale` response
    re-previews with `refreshKey`; a separate “Start a new import” action sets
    `newRun: true` for an intentional identical re-import.
  - Summary cards, a preview table grouped by product, per-row errors, and a
    prominent **deactivation list** (every omitted variant is shown).
  - The wizard uses the **server-issued** `idempotencyKey` returned by preview,
    stores it in `sessionStorage` keyed by the file hash for convenience, and
    reuses it on retry after a lost response. Closing the tab is safe: a
    re-preview of the same file returns the same key. Editing the file produces
    a new hash and a new key. Commit sends
    `{objectKey, previewToken, idempotencyKey, confirmDeactivations: true}`; a
    stale token forces a new preview. The `catalog_import_commits` unique key is
    this value.
  - “Commit” is disabled until preview succeeds. The confirmation dialog repeats
    the deactivation list and requires an explicit acknowledgement.
- Template download: `src/app/[locale]/admin/products/import/template/route.ts`
  or a static `public/` CSV/JSON sample; use the documented header.
- Reuse `AdminTemplate`, `AdminPageHeader`, `Alert`, `Button`, `AdminDataTable`,
  `AdminFormSection`, `EmptyState`. If a new preview component is needed,
  register it in `src/components/ui/manifest.ts` and regenerate the catalog.

### Phase 4 — limits and splitting (no separate job path in v1)

- v1 enforces the **10 MB byte cap before parsing** (from object metadata) and
  the **5,000-record cap during format-aware parsing**:
  - CSV/TSV: count parsed records, not physical lines, so quoted newlines stay
    one record;
  - JSON: count product objects, not nested variants;
  - NDJSON: count product lines.
    Reject a file that exceeds either limit with no partial processing.
- The rejection message must say **split by complete products, never split a
  product's variants across files**. A later file is a full replacement for the
  products it contains; splitting variants would deactivate the earlier ones.
- A background `catalog.import` job (via `jobService`, with a report artifact
  and status) is a follow-up for files above the limit. IMP-AC-08 allows v1 to
  reject them.

### Phase 5 — audit, docs, evidence

- Add action names to the audit inventory if one exists; do not log row content.
- Docs: `docs/domains/catalog-inventory.md` (import format + limits),
  `docs/specs/ADMIN_SPEC.md` (capability/route), `docs/specs/PAGES_SPEC.md`
  (import screen), `docs/specs/COMPONENT-CATALOG.md` if a component changes, and
  the S3/MinIO bucket CORS rule in `docs/operations/DEPLOYMENT.md`.
- Evidence: preview JSON with errors, commit log with counts, audit rows,
  E2E screenshot/assertions.

## 7. Test matrix

| Layer       | Test                                                     | Asserts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ----------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | `tests/unit/catalog-import-parser.test.ts`               | CSV quotes/BOM/CRLF/delimiter, JSON/NDJSON, format detection, invalid JSON.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Unit        | `tests/unit/catalog-import-validation.test.ts`           | Required fields, slug/SKU rules, currency/cents, image URL, duplicate rows, group conflicts.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Unit        | `tests/unit/product-create-action.test.ts` (extend)      | No regression in the existing create/update action.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Integration | `tests/integration/catalog-import.test.ts`               | Preview writes only its audit/preview rows; concurrent previews of one file return one key; a preview overlapping a commit returns that run, not a new key; tab-close resume returns the committed counts; `preview_stale` re-preview supersedes the old row and issues a new key; explicit `newRun` gets a new key; concurrent commits do not double-apply; upload POST policy rejects >10 MB; create/update; omitted variant deactivation; stale preview token; stale refresh after commit returns counts and no new key; conflict → zero writes; stock set/delta and below-reserved rejection; cart/checkout rejects a deactivated variant; audit; RBAC. |
| Integration | `tests/integration/admin-actions.test.ts` (extend)       | Collaborator/anonymous denied on preview/commit.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| E2E         | `tests/e2e/admin-product-import.spec.ts`                 | Presigned browser upload (CORS preflight) → preview errors → fix → commit → product visible; idempotent retry; denied for collaborator.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Static      | `npm run typecheck`, `npm run lint`, design-system audit | Types, lint, no palette debt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## 8. Rollout and rollback

- The v1 plan proposed one **expand** migration,
  `catalog_import_commits`; it was not shipped. GH-213a uses `0021` for the
  case-insensitive SKU index, and GH-213c owns the durable run/item tables in
  migration tag `0023` (journal index 23). The normal release workflow applies each before its code deploy.
- Pre-deploy: apply the documented bucket CORS rule to every deployed bucket
  (local MinIO and production S3) before deploying the upload route and wizard.
  A missing rule makes the browser upload fail at preflight, not at parse.
- No feature flag.
- Rollback is removing the route/UI; the idempotency table can remain (it is
  additive), and imported rows can be archived with the existing
  `archiveProduct` action.
- The dry-run is the safety gate; the commit is transactional. An operator who
  imports the wrong file can archive the created products by slug/SKU.

## 9. Risks

| Risk                                                | Mitigation                                                                                                                           |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Parser accepts malformed CSV silently               | RFC 4180 fixtures, quoted newline/comma tests, reject NUL/unbalanced quotes.                                                         |
| Partial writes on a mid-file error                  | One transaction; re-validate inside it; rollback on any error.                                                                       |
| Duplicate SKU/slug races between preview and commit | Re-validate inside the transaction; `23505` → row error + rollback.                                                                  |
| Large file memory/CPU                               | Hard cap 5,000 rows / 10 MB, bounded read, one transaction; reject larger files with a split-by-product message (job path deferred). |
| Image/option updates silently ignored               | Explicit row error; document the limitation; follow-up extends `updateProduct`.                                                      |
| Stock overwritten by a stale set                    | Lock the inventory row and recompute the delta inside the transaction.                                                               |
| Audit rows leak catalog content                     | Record counts/hash only; no row values or prices.                                                                                    |
| New dependency creep                                | Hand-written parser; no new package.                                                                                                 |

## 10. Definition of done

- All `IMP-AC-*` criteria in #213 have evidence.
- `npm run verify` (or the focused commands plus CI) is green.
- The plan file is updated with any decisions that changed during implementation.
- The PR uses `Closes #213` and includes the evidence table.

## 11. Hardening checklist (added after implementation review)

The original plan covered formats, mapping, duplicate rules, and acceptance criteria, but not the adversarial transport, replay, and parser-work surface. These are now part of the implementation contract:

- **Transport:** bound the whole multipart body before parsing; a signed,
  short-lived preview token binds the actor, file hash, detected format, and a
  per-preview nonce. A fresh preview starts a new import; retrying the same
  preview recovers the committed result.
- **Replay:** serialize same actor/file/format commits with an advisory lock and
  re-check the durable audit row through the active transaction; never wait on a
  second pool connection while holding the transaction.
- **Parser:** reject invalid price/stock text and unclosed quotes; validate all
  repeated product fields; enforce CSV row/column budgets during tokenization;
  cap JSON/NDJSON products, variants, diagnostics, and NDJSON lines before
  materializing the preview; cache header normalization and retained comparison
  values; bound JSON comparison depth.
- **Limits:** cap products, variants, option definitions, option values, and
  images before any duplicate/category lookup or transaction.
- **UI:** bind the preview and confirmation to the exact selected file; ignore
  stale responses; disable file selection while busy; use localized transport
  fallbacks; label a replay as a historical result.
- **Docs:** keep the component manifest/catalog, design-system spec, audit,
  contributor guide, and the six prompts synchronized with the new component and
  its dated file-input exception.

## 12. Remaining scope plans (2026-12-11)

The create-only v1 merged in `c63f156`. The remaining #213 scope is split into
three dependent plans. Implement them in this order; each plan reuses the
previous track's classification and apply path.

| Order | Plan                                                      | Scope                                                                                                                             | Depends on |
| ----- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 1     | [GH-213a](./GH-213a-catalog-import-upsert-stock-media.md) | Upsert/update by slug/SKU, delta/set stock, image/metadata/option updates, deactivation list, plan hash — **implemented in #225** | v1         |
| 2     | [GH-213b](./GH-213b-catalog-import-presigned-upload.md)   | Presigned S3/MinIO POST transport above Vercel's request limit; object-key preview/commit                                         | 213a       |
| 3     | [GH-213c](./GH-213c-catalog-import-background-jobs.md)    | Durable run/item tables, prepare/process jobs, resumable batches, progress/cancel                                                 | 213a, 213b |

### v1 shipped delta (read before trusting the phases above)

The v1 implementation did **not** ship the `catalog_import_commits` table or the
plan-hash token described in sections 6–8. What actually shipped:

- replay is keyed by the durable `admin_audit_log` row plus the preview token
  `jti` (`findCommittedImport`), not a dedicated commits table;
- the signed preview token binds actor, file hash, format, and `jti`, but **not**
  a create/update plan hash;
- the transport is `multipart/form-data` with an 11 MB request cap, not the
  presigned object path;
- `validateParsedCatalog` is create-only and rejects existing slugs/SKUs.

GH-213a adds the plan hash and the update/stock/media work. GH-213b adds the
presigned transport. GH-213c adds the durable run tables and the job path. Do not
implement a second idempotency table in 213a/213b; 213c owns the run identity.

## 13. Track status

- **GH-213a (#225):** implemented; final verification pending. See the
  implementation addendum in the plan for shipped deviations (`skip` not
  emitted, `options: []` retains, blank stock means preserve, token v2, SKU
  lower-index migration `0021`).
- **GH-213b (#226):** presigned transport; not started.
- **GH-213c (#227):** background job path; not started; run tables use
  migration tag `0023` at journal index 23, after the product SKU expand at index 21 and booking contract at index 22.
