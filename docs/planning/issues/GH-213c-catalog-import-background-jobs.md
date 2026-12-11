# GH-213c — Background job path for very large imports

- **Parent issue:** [#213](https://github.com/jtanori/com/issues/213)
- **Status:** Planned — not implemented
- **Depends on:** GH-213a (classification, plan hash, apply-plan) and GH-213b
  (presigned object transport)
- **Record:** GitHub #213 is the system of record (ADR-037). This file is
  implementation scratch while #213 is open.
- **Migration slot:** After the merged main sequence, journal index 21 is
  `0021_product_variant_sku_lower_unique` and index 22 is
  `0021_booking_valid_time_range`. GH-213c must use journal index 23, migration
  tag `0023_<name>`, and `drizzle/meta/0023_snapshot.json`. Do not reuse 0022 or
  renumber either existing journal entry; derive the next index from the journal.

## 1. Outcome

An admin can import a catalog that is too large for the synchronous path. The
file is uploaded directly to object storage (GH-213b), previewed read-only, then
processed by a durable background job in bounded batches. The run reports
progress and per-product failures, resumes after a worker crash, and applies a
`stockMode=delta` exactly once per run.

The synchronous path keeps its all-or-nothing contract for up to 5,000 products /
10 MB. The background path is **resumable and per-batch atomic, not globally
atomic**; that trade-off is explicit in the preview.

## 2. What exists today (verified)

| Concern    | Current behavior                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Job queue  | `src/modules/jobs/service.ts` has `enqueue`, `acquireNextJob` (`FOR UPDATE SKIP LOCKED`), `completeJob`, `failJob`, and `getJobById`.                         |
| Worker     | `src/modules/jobs/worker.ts` drains registered queues. `src/app/api/jobs/process/route.ts` is cron-secret protected and drains all queues.                    |
| Handlers   | `src/modules/jobs/register-handlers.ts` registers `deliverables`, `privacy`, and `maintenance`. There is **no** catalog import queue.                         |
| Job schema | `jobs` has `queue`, `name`, `status`, `payload`, `result`, `attempts`, `maxAttempts`, `lastError`, `scheduledAt`, `lockedAt`, timestamps. No idempotency key. |
| Import     | `commitCatalogImport` writes every product in one transaction. It has no chunking, progress, or run table.                                                    |
| Transport  | GH-213b provides the object-key upload; this track uses it.                                                                                                   |
| Sync caps  | 5,000 products / 10 MB, enforced by `validateParsedCatalog` and the route.                                                                                    |
| Audit      | `catalog.import.preview` and `catalog.import.commit` rows. No run/job audit vocabulary yet.                                                                   |

## 3. Decisions locked for this track

| #   | Decision                  | Choice                                                                                                                                                                                                        | Reason                                                                                  |
| --- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| 1   | Threshold                 | Sync: ≤5,000 products and ≤10 MB. Background: >5,000 products or >10 MB, up to **20,000 products / 40 MB** (provisional; see #2).                                                                             | The worker has a function time limit; the background cap must be measured, not assumed. |
| 2   | Cap validation            | The 20k/40MB defaults are set only after a prepare-time benchmark on the deployed worker plan; if p95 prepare >45 s, lower the cap.                                                                           | Do not advertise a limit the worker cannot meet.                                        |
| 2b  | Parser/classifier budgets | The parser and classifier accept explicit limits. Sync keeps 5k products / 5k variants / 10k scan rows; background uses 20k products / 50k variants / 60k CSV scan rows / 25k NDJSON lines / 200 diagnostics. | The current hard-coded caps would reject a background file before the job sees it.      |
| 3   | Atomicity                 | Background writes are per-batch atomic and resumable. The run is not globally atomic.                                                                                                                         | A single transaction over 20k products would be a long lock and a timeout.              |
| 4   | Preview                   | The preview remains read-only. It reports `mode: "job"`, the full classification counts, and the deactivation list.                                                                                           | The operator sees the same plan as the sync path before enqueueing.                     |
| 5   | Enqueue precondition      | Enqueue only when the preview is `ok`, has `mode: "job"`, and the token matches actor/file/format/plan hash.                                                                                                  | A background job must not start from an invalid or stale plan.                          |
| 6   | Run identity              | One `catalog_import_runs` row per `(actor_user_id, preview_id)` with a unique constraint.                                                                                                                     | The preview `jti` is the idempotency key; a retry returns the same run.                 |
| 7   | Work item                 | One `catalog_import_items` row per product, storing the validated apply plan.                                                                                                                                 | Progress, retries, and per-product failures need a durable unit smaller than the run.   |
| 8   | Item status               | `pending`, `completed`, `failed`, `skipped`. A failed item does not block the rest; the run ends `completed_with_errors`.                                                                                     | A single bad product should not discard 19,999 good ones after a clean preview.         |
| 9   | Delta stock               | The stock plan is stored in the item payload and applied in the same transaction that marks the item `completed`.                                                                                             | A retry skips completed items, so a delta is applied once per run.                      |
| 10  | Prepare / process split   | `catalog-import:prepare` downloads, parses, re-validates, and creates items; `catalog-import:process` applies batches.                                                                                        | The API enqueue stays fast; the expensive parse runs in the worker.                     |
| 11  | Prepare atomicity         | Items and the `preparedAt` marker are written in one transaction. A retry sees `preparedAt` and skips to process.                                                                                             | A crash cannot leave a half-created item set.                                           |
| 12  | Plan binding              | Prepare recomputes the plan hash and compares it with the token. A mismatch marks the run `stale` and writes no items.                                                                                        | The file previewed must be the file applied.                                            |
| 13  | Processing batch          | Default 100 items, selected `ORDER BY row FOR UPDATE SKIP LOCKED`.                                                                                                                                            | Bounded lock time, deterministic order, concurrent workers cannot double-claim.         |
| 14  | Worker time budget        | Default 45 s or the batch ceiling, whichever comes first; then enqueue a continuation in the same transaction.                                                                                                | Fits a 60 s function with margin; avoids a killed worker losing the next batch.         |
| 15  | Continuation              | The continuation job is enqueued in the same transaction as the last batch update, with a 10 s delay.                                                                                                         | The current drain must not immediately pick it up and exceed the function duration.     |
| 16  | Capability at run time    | Prepare and process reload the actor and require `catalog:manage`; `inventory:manage` when the run writes inventory or stock.                                                                                 | A user who lost permission between preview and run must not keep writing.               |
| 17  | Object lifecycle          | Delete the object after prepare succeeds; keep it on prepare failure for retry; lifecycle expires it after 24 h.                                                                                              | Items are self-contained after prepare, so the file is no longer needed.                |
| 18  | Cancellation              | `canceled` is checked before each batch; an in-flight batch completes.                                                                                                                                        | Do not abort a transaction mid-write.                                                   |
| 19  | Re-run semantics          | The same preview returns the same run. A new preview is a new run and may apply a delta again.                                                                                                                | Delta replay safety is tied to the preview identity, exactly like the sync path.        |
| 20  | Audit                     | `catalog.import.job.enqueued`, `catalog.import.commit` (on completion), `catalog.import.job.failed`, `catalog.import.job.canceled`.                                                                           | A per-item audit row would flood the log; the item table is the item record.            |
| 21  | Sync path unchanged       | The existing `commitCatalogImport` stays the sync entry point and shares `applyProductPlan` with the job.                                                                                                     | One write path, two orchestration modes.                                                |

## 4. Data model

Add to `src/infrastructure/db/schema.ts`, then generate the migration with
`npm run db:generate` (ADR-029). Do not hand-write the SQL snapshot.

### 4.1 `catalog_import_runs`

| Column                                  | Type        | Notes                                                                                                    |
| --------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------- |
| `id`                                    | uuid pk     | default random                                                                                           |
| `actorUserId`                           | uuid        | FK `users.id`, `on delete set null`                                                                      |
| `fileHash`                              | varchar(64) | SHA-256 of the decoded file text                                                                         |
| `format`                                | varchar(16) | `csv` / `tsv` / `json` / `ndjson`                                                                        |
| `objectKey`                             | text        | the namespaced upload key (never returned to the client in errors)                                       |
| `previewId`                             | uuid        | the preview token `jti`                                                                                  |
| `planHash`                              | varchar(64) | the plan the operator confirmed                                                                          |
| `status`                                | varchar(32) | `queued`, `preparing`, `processing`, `completed`, `completed_with_errors`, `stale`, `failed`, `canceled` |
| `totalProducts`                         | integer     | set by prepare                                                                                           |
| `processedProducts`                     | integer     | completed + failed + skipped                                                                             |
| `counts`                                | jsonb       | created/updated/skipped/failed/deactivated/stock changes                                                 |
| `issues`                                | jsonb       | bounded to 200 safe issue objects                                                                        |
| `requiresInventory`                     | boolean     | set by prepare from the plan                                                                             |
| `preparedAt`                            | timestamptz | null until items are committed                                                                           |
| `jobId`                                 | uuid        | current job, FK `jobs.id` `on delete set null`                                                           |
| `errorCode`                             | varchar(64) | safe code, no exception text                                                                             |
| `createdAt`, `updatedAt`, `completedAt` | timestamptz | standard timestamps                                                                                      |

Indexes and constraints:

- unique `(actor_user_id, preview_id)` — idempotent enqueue.
- index `(status, created_at)` — operator/status queries.
- index `(actor_user_id, created_at)` — the actor's run list.

### 4.2 `catalog_import_items`

| Column                   | Type         | Notes                                                       |
| ------------------------ | ------------ | ----------------------------------------------------------- |
| `id`                     | uuid pk      | default random                                              |
| `runId`                  | uuid         | FK `catalog_import_runs.id` `on delete cascade`             |
| `row`                    | integer      | source row/product index for the report                     |
| `slug`                   | varchar(255) | product slug                                                |
| `action`                 | varchar(16)  | `create` / `update` / `skip`                                |
| `payload`                | jsonb        | validated apply plan; no file content beyond catalog fields |
| `status`                 | varchar(16)  | `pending` / `completed` / `failed` / `skipped`              |
| `errorCode`              | varchar(64)  | safe code for a failed item                                 |
| `createdAt`, `updatedAt` | timestamptz  | standard timestamps                                         |

Indexes and constraints:

- unique `(run_id, slug)`.
- index `(run_id, status, row)` — the batch selector.

### 4.3 Payload shape

```ts
interface ImportItemPayload {
  row: number;
  slug: string;
  action: "create" | "update" | "skip";
  productId: string | null;
  input: CreateProductInput | UpdateProductInput;
  deactivateVariantIds: string[];
  stock: StockPlan[];
  images: "preserve" | "replace";
}
```

Reuse GH-213a's `ProductPlan`. Do not invent a second mapping. Bound a single
item payload to 256 KB; a product over that is a row error before enqueue.

## 5. Run lifecycle

```text
queued
  -> preparing        (prepare job claims the run)
  -> processing       (items committed; process job enqueued atomically)
  -> completed        (no pending items, no failures)
  -> completed_with_errors (no pending items, at least one failed item)
  -> stale            (plan hash or file hash mismatch; zero writes)
  -> failed           (terminal prepare/process error; safe code recorded)
  -> canceled         (operator request; no further batches)
```

Rules:

- Only `queued` can transition to `preparing` (`UPDATE … WHERE status='queued'
RETURNING`). A second prepare job sees no row and returns.
- `preparing -> processing` and the first process job enqueue happen in one
  transaction.
- `processing -> processing` is allowed for continuations; the item
  `FOR UPDATE SKIP LOCKED` selector makes two workers safe. The run row is
  locked for each batch update.
- A batch transaction marks items and updates the run counters together. If it
  rolls back, the items remain `pending`.
- A terminal error marks the run `failed` (or `stale`) and records a safe code
  **before** the handler throws `TerminalJobError`; the run must never stay
  `preparing`/`processing` with no job. It does not retry.
- A transient DB/storage error throws so `JobService.failJob` applies the
  exponential backoff. The run stays `preparing`/`processing` and is resumable;
  completed items stay completed. If retries are exhausted, the operator
  re-enqueues the run (see §8).
- A lost response or a duplicate enqueue returns the existing run by
  `(actor, previewId)`.

## 6. API

### 6.1 Enqueue

`POST /api/v1/admin/products/import/jobs`

Auth: `catalog:manage`; `inventory:manage` when the preview requires it.

```json
{
  "objectKey": "imports/<actor>/<uuid>/catalog.csv",
  "previewToken": "<signed token>",
  "confirm": true,
  "confirmDeactivations": true
}
```

Response `202`:

```json
{
  "data": {
    "runId": "<uuid>",
    "status": "queued",
    "replayed": false
  }
}
```

Behavior:

1. Validate the object key (GH-213b helper) and the token (actor/file/format/plan
   hash). The token must be `mode: "job"`.
2. If a run already exists for `(actor, previewId)`, return it with
   `replayed: true`; do not enqueue a second job.
3. Insert the run in `queued` and enqueue `catalog-import:prepare` **in the same
   transaction** (`JobService.enqueue` gains an optional transaction argument).
4. Audit `catalog.import.job.enqueued` with the run id, file hash, format, and
   product count. No row content.
5. Return `202`.

Errors: `preview_required`, `preview_stale`, `object_not_found`,
`object_too_large`, `forbidden`, `import_too_large`, `run_in_progress`.

### 6.2 Status

`GET /api/v1/admin/products/import/jobs/[id]`

Auth: the run's actor, or `jobs:manage`.

```json
{
  "data": {
    "id": "<uuid>",
    "status": "processing",
    "totalProducts": 12000,
    "processedProducts": 3400,
    "counts": {
      "createdProducts": 1200,
      "updatedProducts": 2100,
      "skippedProducts": 100,
      "failedProducts": 0,
      "deactivatedVariants": 12,
      "stockChanges": 800
    },
    "issues": [],
    "createdAt": "...",
    "updatedAt": "...",
    "completedAt": null
  }
}
```

- Return at most 200 issues; the rest are summarized as `truncated: true`.
- Never return item payloads, the object key, or exception text.

### 6.3 Cancel

`POST /api/v1/admin/products/import/jobs/[id]/cancel`

- Allowed for the actor or `jobs:manage`.
- Allowed only from `queued`, `preparing`, or `processing`.
- Sets `canceled`; the handler checks before each batch. An in-flight batch
  completes. Audit `catalog.import.job.canceled`.

### 6.4 Preview mode

Extend GH-213b's preview response:

```ts
mode: "sync" | "job";
summary: {
  products;
  variants;
  errors;
  create;
  update;
  skip;
  deactivate;
}
requiresInventoryCapability: boolean;
```

- `mode: "job"` when `summary.products > 5_000` or the object size is >10 MB.
- The preview is still read-only. For a job-mode preview, cap the `products`
  array at 200 rows; the counts are authoritative.
- Above 20,000 products or 40 MB, the preview returns `ok: false` with
  `import_too_large` and the split-by-product guidance.
- The signed token includes `mode` so the sync commit cannot accept a job-sized
  file and the enqueue endpoint cannot accept a sync-sized file.
- **Preview cost is part of the cap.** The preview route still parses and
  classifies synchronously. Benchmark a 20k/40 MB file against the route's
  function budget before documenting the cap. If preview p95 exceeds the route
  budget, lower the cap or move job-mode classification into a
  `catalog-import:preview` job; do not ship a cap the preview cannot serve.

## 7. Implementation phases

### Phase 1 — schema and migration

Files:

- `src/infrastructure/db/schema.ts`
- `drizzle/0021_catalog_import_runs.sql` (generated)
- `drizzle/meta/*`

Steps:

1. Add the two tables, indexes, and FKs to `schema.ts`.
2. Run `npm run db:generate`, inspect the SQL, and confirm it is expand-only
   (no `DROP`, `ALTER TYPE`, or destructive statement).
3. Add the migration to the release plan; it is additive and can ship before the
   code.
4. Update the schema comments and `docs/architecture/DOMAIN-MAP.md`.
5. Add a fresh-database migration test if the existing chain test enumerates
   tables.

### Phase 1b — parser and classifier budgets

Files:

- `src/modules/catalog/import/parser.ts`
- `src/modules/catalog/import/validation.ts`
- `src/modules/catalog/import/service.ts`

The current parser and classifier hard-code the sync caps:

- `MAX_DELIMITED_ROWS = 10_000`, `MAX_JSON_PRODUCTS = 5_000`,
  `MAX_NDJSON_LINES = 10_000`, `MAX_DIAGNOSTICS = 200`;
- `MAX_IMPORT_RECORDS = 5_000`, `MAX_IMPORT_VARIANTS = 5_000`,
  `MAX_IMPORT_IMAGES = 50_000`, `MAX_IMPORT_OPTIONS = 5_000`,
  `MAX_IMPORT_OPTION_VALUES = 20_000`.

A 20k-product background file would be rejected by these before the job runs.
Change the signatures to accept a limits object, with the current values as the
sync defaults:

```ts
export interface ImportLimits {
  maxProducts: number;
  maxVariants: number;
  maxDelimitedScanRows: number;
  maxNdjsonLines: number;
  maxImages: number;
  maxOptions: number;
  maxOptionValues: number;
  maxDiagnostics: number;
}

export function parseImportFile(input, limits?: Partial<ImportLimits>): ParsedCatalog;
export function classifyCatalog(parsed, options: { limits?: Partial<ImportLimits> }): Promise<...>;
```

Background defaults (GH-213c):

| Limit              | Sync   | Background |
| ------------------ | ------ | ---------- |
| Products           | 5,000  | 20,000     |
| Variants           | 5,000  | 50,000     |
| CSV/TSV scan rows  | 10,000 | 60,000     |
| NDJSON lines       | 10,000 | 25,000     |
| Images             | 50,000 | 200,000    |
| Option definitions | 5,000  | 20,000     |
| Option values      | 20,000 | 80,000     |
| Diagnostics        | 200    | 200        |

Rules:

- The **product** cap is applied after grouping CSV/TSV rows by slug; the
  **variant** cap is the row count.
- The scan-row cap is a parser memory guard, not the public record cap; it must
  be at least the variant cap plus a small margin.
- The preview for `mode: "job"` passes the background limits; the sync preview
  keeps the sync limits. The token includes the mode so the wrong limit set
  cannot be used.
- The parser must still reject the file before any duplicate/category lookup
  when a budget is exceeded.
- Lower the background numbers if the preview benchmark (see §6.4) cannot serve
  them; keep the sync defaults unchanged.

Unit tests:

- 5,001 products in job mode succeeds; 5,001 in sync mode fails.
- 20,001 products in job mode fails with `import_too_large`.
- 5,001 variants in job mode succeeds; 50,001 fails.
- 60,001 CSV scan rows fails before classification.
- The diagnostics cap is unchanged in both modes.

### Phase 2 — shared apply path

Use the `src/modules/catalog/import/apply.ts` introduced by GH-213a. Do not
fork it. Its contract is:

```ts
export interface AppliedProductCounts {
  createdProducts: number;
  updatedProducts: number;
  skippedProducts: number;
  createdVariants: number;
  updatedVariants: number;
  deactivatedVariants: number;
  stockChanges: number;
}

export async function applyProductPlan(
  plan: ProductPlan,
  tx: CatalogTransaction,
): Promise<AppliedProductCounts>;
```

Behavior:

- `create`: `catalogService.createProduct(plan.input, tx)`.
- `update`: `catalogService.updateProduct(plan.productId, plan.input, tx)` then
  apply `plan.stock` for existing variants in SKU order.
- `skip`: return zero counts; still apply deactivations? A `skip` product with
  omitted variants is not a skip; the classifier marks it `update` when the
  deactivation set is non-empty. Assert that in the classifier.
- The sync `commitCatalogImport` (GH-213a) already calls this function in its
  single transaction; assert that in a regression test rather than duplicating
  the logic.
- The function must not start its own transaction.

### Phase 3 — run service

New file: `src/modules/catalog/import/run-service.ts`

Functions:

```ts
createRun({ actorId, fileHash, format, objectKey, previewId, planHash, requiresInventory }): Promise<{ run; replayed }>;
getRunForActor(runId, actorId): Promise<Run | null>;
claimPrepare(runId): Promise<Run | null>;
commitPreparedRun(runId, items, counts, nextJobId): Promise<void>;
claimBatch(runId, limit): Promise<Item[]>;
completeItems(runId, results, nextJobId?): Promise<void>;
finishRun(runId, status, counts, issues?): Promise<void>;
cancelRun(runId, actorId): Promise<Run | null>;
```

Rules:

- `createRun` uses `INSERT … ON CONFLICT (actor_user_id, preview_id) DO NOTHING
RETURNING`; on conflict, select the existing row and return `replayed: true`.
- `claimPrepare` is a conditional update; a second worker gets `null`.
- `commitPreparedRun` inserts items in chunks of 500 inside one transaction,
  sets `totalProducts`, `preparedAt`, `status='processing'`, and inserts the
  process job. All in the same transaction.
- `claimBatch` locks the run row and selects pending items with
  `FOR UPDATE SKIP LOCKED`.
- `completeItems` updates item statuses and the run counters in the same
  transaction as the writes (the caller passes the transaction).
- `finishRun` writes the terminal status and `completedAt`; it is idempotent.

### Phase 4 — prepare handler

New file: `src/modules/catalog/import/job.ts`

```ts
export async function catalogImportHandler(
  payload: Record<string, unknown>,
  job: JobRecord,
): Promise<Record<string, unknown> | void>;
```

Dispatch on `job.name`:

- `catalog-import:prepare` → `prepareRun`.
- `catalog-import:process` → `processRun`.
- Anything else → `TerminalJobError`.

`prepareRun(runId)`:

1. Load the run. If terminal, return.
2. `claimPrepare`; if another worker owns it, return.
3. Load the actor; require `catalog:manage`; if the token/plan says inventory,
   require `inventory:manage`. If lost, `TerminalJobError("forbidden")`.
4. Download the object with GH-213b's bounded reader (background cap + 1 MB
   slack), decode UTF-8, and hash it.
5. Compare the hash with `run.fileHash`; mismatch → `stale`.
6. Parse and classify with GH-213a's `classifyCatalog` (`mode: "upsert"`).
   Compare the plan hash with `run.planHash`; mismatch → `stale`.
7. Enforce the background caps. Over the cap → terminal
   `import_too_large_for_worker`.
8. Map to items, reject any item payload over 256 KB, and call
   `commitPreparedRun` with the process job enqueue in the same transaction.
9. After the commit, delete the object best-effort.
10. Return `{ runId, prepared: true, items: n }`.

The prepare job has a hard time check before step 6 and at item-chunk boundaries.
If it exceeds the budget, throw a terminal `import_too_large_for_worker` so the
operator splits the file instead of retrying forever.

### Phase 5 — process handler

`processRun(runId)`:

1. Load the run. If terminal, return.
2. Require the actor's capabilities. If lost, terminal `forbidden`.
3. Record `start = Date.now()`.
4. Loop:
   - If `Date.now() - start > CATALOG_IMPORT_TIME_BUDGET_MS`, stop.
   - `db.transaction`:
     - Lock the run row `FOR UPDATE`; re-check it is `processing`.
     - `claimBatch(runId, CATALOG_IMPORT_BATCH_SIZE)`.
     - If no items:
       - `finishRun(runId, hasFailures ? "completed_with_errors" : "completed")`.
       - Write the `catalog.import.commit` audit row with totals and `runId`.
       - Return.
     - For each item:
       - `applyProductPlan(item.payload, tx)`.
       - Mark the item `completed` with its counts; on a row/unique/validation
         error, mark it `failed` with a safe code and continue. A transient
         database error throws and rolls back the batch.
     - Update `processedProducts` and `counts`.
     - If pending items remain and the budget is nearly exhausted, enqueue the
       continuation `catalog-import:process` job in the same transaction with a
       10 s delay, set `jobId`, and stop the loop.
5. Return `{ runId, processed, remaining }`.

The batch transaction includes the catalog writes, the item statuses, the run
counters, and the continuation enqueue. That is the atomicity boundary.

### Phase 6 — worker registration and route

Files:

- `src/modules/jobs/register-handlers.ts`
- `src/app/api/jobs/process/route.ts`
- `src/modules/jobs/service.ts` (optional transaction argument for `enqueue`)

Changes:

1. Register:
   ```ts
   defaultWorker.registerHandler("catalog-import", catalogImportHandler);
   ```
2. `enqueue(queue, name, payload, options?, tx?)` uses the supplied transaction
   when present. Existing callers are unchanged.
3. The worker route already drains all registered queues; no new branch. Set
   `export const maxDuration = 60;` (or the deployment's supported value) and
   document the correlation with the 45 s budget. If the project is on a plan
   that supports 300 s, raise both together and re-measure the cap.
4. Add an overall worker budget: record `start`, and before each queue/job stop
   draining when `Date.now() - start > WORKER_TIME_BUDGET_MS` (default 50 s).
   Return `{ status: "ok", partial: true, results }` so the next cron tick
   continues. This prevents a slow catalog batch from starving the other queues
   or exceeding the function limit.
5. The maintenance sweep does not need a catalog-specific step; a run with a
   lost job can be re-enqueued by an operator action (see §8).

### Phase 7 — enqueue/status/cancel routes

Files:

- new `src/app/api/v1/admin/products/import/jobs/route.ts`
- new `src/app/api/v1/admin/products/import/jobs/[id]/route.ts`
- new `src/app/api/v1/admin/products/import/jobs/[id]/cancel/route.ts`

Rules:

- Reuse the API envelope, `requireApiUser`, `requireCapability`, and the
  preview-token decoder.
- The enqueue route never parses the file; it creates the run and the prepare
  job.
- Status is actor-scoped; `jobs:manage` may inspect any run.
- Cancel is actor-scoped; `jobs:manage` may cancel any run.
- No route returns the object key or item payloads.

### Phase 8 — preview and sync-guard changes

Files:

- `src/app/api/v1/admin/products/import/route.ts`
- `src/app/api/v1/admin/products/import/upload/route.ts`
- `src/modules/catalog/import/contract.ts`

Changes:

1. The upload intent accepts `purpose: "sync" | "background"` and selects the
   matching cap. The client cannot set the cap directly.
2. The preview reads the object with the selected cap, passes the matching
   `ImportLimits` to `previewCatalogImport`, and returns `mode`.
3. The sync commit rejects `mode === "job"` with `import_too_large` and the
   message "This file must run in the background."
4. The enqueue route rejects `mode === "sync"` with `not_a_background_import`.
5. The preview token includes `mode` and `planHash`.
6. The preview `products` array is capped at 200 rows; the counts and
   deactivations list are the authoritative summary.

### Phase 9 — UI

Files:

- `src/components/catalog/catalog-import-wizard.tsx`
- `src/modules/catalog/import/client.ts`
- `messages/en.json`, `messages/es-MX.json`

Changes:

1. When `preview.mode === "job"`, replace the commit button with **Run in
   background** and show the expected batch behavior.
2. Enqueue, then poll `GET .../jobs/[id]` every 2 s while the run is
   `queued|preparing|processing`. Stop on a terminal status.
3. Show:
   - a progress bar (`processedProducts / totalProducts`);
   - created/updated/skipped/failed counts;
   - deactivations and stock-change counts;
   - up to 20 failed rows with their safe code;
   - a cancel button while non-terminal.
4. Keep the deactivation confirmation before enqueue.
5. On completion, refresh the router so the product list reflects the writes.
6. A `stale` or `failed` run shows the error code and a "Preview again" action.
7. Do not add a new component for the progress bar; use existing primitives. If
   a reusable `ImportRunProgress` is added, register it in
   `src/components/ui/manifest.ts` and regenerate the catalog.

### Phase 10 — docs and evidence

- `docs/guides/BACKGROUND-JOBS.md`: queue names, handler registration, retry
  semantics, time budget, and the run/item tables.
- `docs/architecture/ARCHITECTURE.md`: the catalog import worker path.
- `docs/domains/catalog-inventory.md`: sync vs background limits, atomicity,
  delta replay, and the split-by-product guidance.
- `docs/specs/ADMIN_SPEC.md` and `docs/specs/PAGES_SPEC.md`: the job-mode import
  screen and progress states.
- `docs/operations/DEPLOYMENT.md`: cron/worker duration, the background cap, and
  the object lifecycle.
- Evidence: a 6,000-product fixture (or a smaller fixture with batch size 1),
  run status transitions, counts, a forced retry that does not double-apply a
  delta, and a canceled run.

## 8. Recovery and operator actions

| Situation                                    | Action                                                                                                         |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Prepare job lost after `queued`              | Re-enqueue with the same run id from the admin jobs surface (add a small action) or retry the job.             |
| Prepare failed `stale`                       | Start a new preview; the file/database changed.                                                                |
| Prepare failed `import_too_large_for_worker` | Split by complete products and import each file; never split a product's variants.                             |
| Process job exhausted retries                | Inspect `lastError`; fix the transient cause; re-enqueue the same run id.                                      |
| Items failed                                 | The run is `completed_with_errors`; export the failed rows, fix them, and run a new import for those products. |
| Run stuck in `processing` with no job        | Re-enqueue the run; completed items are skipped.                                                               |
| Operator cancels                             | The current batch finishes; pending items remain pending and can be resumed by a new run.                      |
| Delta run completed and the operator re-runs | A new preview/run applies the delta again. The UI must warn.                                                   |

Add an admin-only "Resume import run" action only if the status API shows a run
with no active job. It calls the same enqueue service with the existing run id;
it must not create a second run or duplicate items.

## 9. Edge cases

| Case                                                         | Required behavior                                                                      |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| 5,001 products, 8 MB                                         | Preview `mode: "job"`; sync commit rejects; enqueue succeeds.                          |
| 6,000 products, 11 MB                                        | Presigned background upload; preview job-mode.                                         |
| 20,001 products                                              | Preview `ok: false`, `import_too_large`; no enqueue.                                   |
| File has 200 diagnostics                                     | Preview `ok: false`; no enqueue.                                                       |
| DB changes between preview and prepare                       | Plan hash mismatch → `stale`, no items, no writes.                                     |
| DB changes after prepare, before a batch                     | The item write uses current rows; a unique conflict marks that item failed.            |
| Worker crashes mid-batch                                     | Batch transaction rolls back; items stay pending; the job retries.                     |
| Worker crashes after a batch commit, before the continuation | The continuation is in the same transaction as the batch; it exists.                   |
| Continuation enqueue fails                                   | The batch transaction rolls back; no items marked complete without a continuation.     |
| Two process jobs claim the same run                          | Item `FOR UPDATE SKIP LOCKED` prevents double-claim; the run lock serializes counters. |
| Delta item applied, then the run is re-enqueued              | The item is `completed`; it is skipped.                                                |
| A `set` item is retried                                      | Idempotent: same target.                                                               |
| A product is deleted after prepare                           | `updateProduct` throws not found; item failed; run `completed_with_errors`.            |
| A SKU is taken by another product after prepare              | Unique violation; item failed; the rest continue.                                      |
| Actor loses `catalog:manage` mid-run                         | Terminal `forbidden`; no further batches.                                              |
| Cancel during prepare                                        | The prepare transaction completes or rolls back; the process stage sees `canceled`.    |
| Cancel during a batch                                        | The batch completes; no new batch starts.                                              |
| Object expired before prepare                                | Terminal `object_not_found`; no writes; ask for a new upload.                          |
| Object deleted after prepare                                 | Processing continues from items; the object is not needed.                             |
| A single item payload exceeds 256 KB                         | Prepare rejects the file with a row error before creating items.                       |
| The run is retried with the same previewId                   | Return the existing run, never a second item set.                                      |
| A new preview of the same bytes                              | New `jti`, new run, delta applies again; the UI warns.                                 |

## 10. Test matrix

| Layer       | Test                                                       | Asserts                                                                                                                                                                                                                           |
| ----------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | `tests/unit/catalog-import-parser.test.ts` (extend)        | Background limits accept 5,001 products and reject 20,001; sync defaults unchanged; CSV scan-row and NDJSON-line budgets.                                                                                                         |
| Unit        | new `tests/unit/catalog-import-run.test.ts`                | Status transitions, idempotent `createRun`, cancel rules, safe code mapping.                                                                                                                                                      |
| Unit        | new `tests/unit/catalog-import-job.test.ts`                | Handler dispatch, terminal vs retryable errors, time-budget continuation.                                                                                                                                                         |
| Integration | new `tests/integration/catalog-import-job.test.ts`         | 6k (or batch-size-1) run: enqueue → prepare → process → completed; status counts; delta applied once across a retry; failed item continues; stale plan → zero writes; cancel; capability loss; duplicate enqueue returns one run. |
| Integration | `tests/integration/catalog-import.test.ts` (extend)        | Sync and background share `applyProductPlan`; sync rejects a job-mode file; counts match.                                                                                                                                         |
| Integration | `tests/integration/catalog-import-upload.test.ts` (extend) | Background cap on the upload intent and preview; over-cap rejection.                                                                                                                                                              |
| Integration | `tests/integration/jobs.test.ts` (extend)                  | `catalog-import` handler registration; retry/backoff; completion; no double batch.                                                                                                                                                |
| E2E         | new `tests/e2e/admin-product-import-background.spec.ts`    | Job-mode preview, enqueue, progress, completion, product visible; cancel path; stale/failure messaging.                                                                                                                           |
| Static      | `npm run typecheck`, `npm run lint`, design-system audit   | Types, lint, no new component debt.                                                                                                                                                                                               |

Focused commands:

```bash
npx vitest run tests/unit/catalog-import-run.test.ts tests/unit/catalog-import-job.test.ts
npx vitest run tests/integration/catalog-import-job.test.ts tests/integration/catalog-import.test.ts tests/integration/jobs.test.ts tests/integration/catalog-import-upload.test.ts
npx playwright test tests/e2e/admin-product-import-background.spec.ts
npm run typecheck && npm run lint
```

Final gate: `npm run verify` once the PR is otherwise clean. The CI full gate is
the authoritative run.

## 11. Security

- The enqueue, status, and cancel routes require `catalog:manage`;
  `inventory:manage` is required when the run writes inventory or stock.
- Capability is re-checked at prepare and before each batch; a revoked user
  cannot keep writing.
- The run is actor-scoped; `jobs:manage` is the only cross-actor read/cancel.
- The preview token binds actor, file hash, format, mode, `jti`, and `planHash`.
  A stale token cannot enqueue.
- The object key is never returned in status/errors; audit rows store a hash.
- Item payloads contain catalog fields, not secrets. Status responses expose
  counts and safe codes only.
- A failed item records a fixed code; exception text (which may contain SQL or
  connection details) is not stored.
- The bucket stays private; GH-213b's CORS/lifecycle rules apply.
- A background run is not a permission-escalation path: it uses the same
  `catalogService`/`inventoryService` functions as the sync path.

## 12. Rollout and rollback

- **Deployment order:** migrate `0021`, deploy the run tables and worker code,
  then enable the job-mode UI. The sync path is unaffected.
- The feature is additive. A deployment without the UI can still process runs
  created by the API.
- Kill switch: unset the `catalog-import` handler registration (code rollback)
  or stop draining the queue. Existing runs remain `queued`/`processing` and
  can be resumed after rollback.
- The tables can remain after a rollback; they are additive.
- A canceled or failed run leaves completed product writes in place. There is no
  automatic rollback of a background import; the report is the record. An
  operator corrects failed/skipped products with a follow-up import.
- Monitor: queue depth, prepare duration, batch duration, failed-item rate,
  stale-run rate, and object cleanup.

## 13. Definition of done

- `IMP-BG-AC-01`: A file above 5,000 products or 10 MB previews in `job` mode
  and cannot be committed synchronously.
- `IMP-BG-AC-02`: An enqueue creates exactly one run per `(actor, previewId)`
  and one prepare job; a duplicate enqueue returns the same run.
- `IMP-BG-AC-03`: Prepare writes items and a `preparedAt` marker atomically; a
  retry does not duplicate items.
- `IMP-BG-AC-04`: A plan-hash mismatch marks the run `stale` and writes no
  catalog rows.
- `IMP-BG-AC-05`: Process writes in bounded batches; each batch commit also
  advances item statuses, run counters, and the continuation job.
- `IMP-BG-AC-06`: A worker crash/retry resumes pending items and does not apply
  a completed delta twice.
- `IMP-BG-AC-07`: A failed item is reported and does not block the remaining
  items; the run ends `completed_with_errors` with safe codes.
- `IMP-BG-AC-08`: Status/cancel are actor-scoped; `jobs:manage` can inspect and
  cancel; a revoked actor stops writing.
- `IMP-BG-AC-09`: The object is deleted after prepare; abandoned objects expire
  via lifecycle.
- `IMP-BG-AC-10`: The sync path still passes its full suite and shares
  `applyProductPlan`.
- `IMP-BG-AC-11`: The background cap is measured against the deployed worker
  duration and documented; a file above the cap is rejected with split guidance.
- `IMP-BG-AC-12`: The parser and classifier accept explicit limits; a
  5,001-product file parses in job mode, 20,001 fails, and the sync defaults are
  unchanged.
- `IMP-BG-AC-13`: Focused tests, typecheck, lint, and the background E2E pass;
  the CI full gate is green on the final commit.

## 14. Service/tooling plan

- **App:** Next.js dev server or the Playwright-managed server.
- **Database:** local Postgres 16 (`docker compose up -d`); apply the generated
  `0021` migration; run the standard seed. Do not reset an unverified database.
- **Storage:** MinIO on `localhost:9002` with the GH-213b CORS/lifecycle setup;
  a 40 MB fixture upload proves the background cap.
- **Jobs:** invoke the worker with
  `curl -X POST -H "Authorization: Bearer $CRON_SECRET" http://localhost:3000/api/jobs/process`.
  For deterministic tests, call `defaultWorker.drainQueue("catalog-import", n)`
  directly or run a single batch with a batch size of 1.
- **Health checks:** `curl -sf http://localhost:9002/minio/health/live`;
  `pg_isready`; the worker response must be `status: "ok"`.
- **Fidelity:** a local worker proves queue semantics and resumability, not the
  deployed function duration. The cap must be measured on the deployed plan
  before it is documented as supported.
