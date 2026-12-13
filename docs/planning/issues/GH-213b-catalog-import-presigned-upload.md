# GH-213b — Presigned upload transport for catalog imports

- **Parent issue:** [#213](https://github.com/jtanori/com/issues/213)
- **Tracked issue:** [#226](https://github.com/jtanori/com/issues/226)
- **Depends on:** GH-213a (#225 — classification, plan hash, and the JSON commit contract)
- **Unblocks:** GH-213c (#227 — background jobs), which reuses the object-key transport, [#240](https://github.com/jtanori/com/issues/240) (background-tier / larger upload size cap), and [#244](https://github.com/jtanori/com/issues/244) (R2 presigned PUT, ETag cleanup, per-actor upload budget, CI permissions)
- **Record:** GitHub #213 / #226 are the system of record (ADR-037). This file is implementation scratch while #226 is open.

## 1. Outcome

The admin import wizard uploads the catalog file **directly to S3/MinIO** with a
short-lived presigned request. The Next.js function receives only an object key,
not the file body. This removes Vercel's ~4.5 MB function request limit from the
import path and lets the existing 10 MB import cap be enforced by object storage
and re-checked by the server. Larger background-tier caps are deferred to
[#227](https://github.com/jtanori/com/issues/227) and
[#240](https://github.com/jtanori/com/issues/240).

The multipart transport stays available for small files and direct API clients.
The route dispatches on `Content-Type`, so the change is additive.

## 2. What exists today (verified)

| Concern          | Current behavior                                                                                                                                                                                                     |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Import route     | `POST /api/v1/admin/products/import` accepts `multipart/form-data`, reads the whole body with `readBoundedRequestBytes`, and reconstructs a `Request` to call `formData()`.                                          |
| Caps             | `MAX_IMPORT_BYTES = 10_000_000`; `MAX_IMPORT_REQUEST_BYTES = 11_000_000`. Vercel rejects a function request above ~4.5 MB before this code runs.                                                                     |
| Storage          | `src/modules/storage/service.ts` has `uploadFile`, `downloadFile`, `getObjectInfo`, `getSignedDownloadUrl`, and `deleteFile`. It has **no upload presign**. `getObjectInfo` currently swallows all errors as `null`. |
| SDKs             | `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` (`^3.1182.0`) are installed. `@aws-sdk/s3-presigned-post` is **not** installed.                                                                             |
| Storage config   | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` (all registered in `src/modules/settings/registry.ts`).                                              |
| CSP              | `src/infrastructure/security/csp.ts` allows `originFromUrl(s3Endpoint)` in `img-src`/`connect-src`, which misses virtual-hosted `https://<bucket>.<host>` when `S3_FORCE_PATH_STYLE=false`.                          |
| Local/CI storage | `docker-compose.yml` sets `MINIO_DEFAULT_BUCKETS: commerce` (while runtime uses `commerce-deliverables`). CI polls `http://localhost:9002/minio/health/live` and runs `tests/integration/storage.test.ts`.           |
| Client transport | `src/modules/catalog/import/client.ts` always sends `FormData` with the `File`.                                                                                                                                      |
| Wizard           | `src/components/catalog/catalog-import-wizard.tsx` owns file selection, preview/commit state, and stale-response guards.                                                                                             |
| OpenAPI / i18n   | `tests/unit/openapi-spec.test.ts` requires every `/api/v1/**/route.ts` in `src/modules/api/openapi.ts`. `tests/unit/i18n.test.ts` enforces parity between `messages/en.json` and `messages/es-MX.json`.              |

The v1 plan already chose a presigned **POST policy** with a `1..10_000_000` byte
`content-length-range`. This track implements that choice.

## 3. Decisions locked for this track

| #   | Decision               | Choice                                                                                                                                                                                                                                                                                                                                                                                                                           | Reason                                                                                                                                                       |
| --- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Upload mechanism       | Presigned **POST policy** with `content-length-range`, not a presigned PUT.                                                                                                                                                                                                                                                                                                                                                      | A POST policy enforces the size range at storage time; a PUT cannot reliably enforce a browser-supplied `Content-Length`.                                    |
| 2   | Dependency             | Add `@aws-sdk/s3-presigned-post` at the same version family as `@aws-sdk/client-s3` (`^3.1182.0`) and record it in a new ADR (ADR-045).                                                                                                                                                                                                                                                                                          | AGENTS requires an ADR for a new dependency. The package is the official AWS implementation of the chosen policy.                                            |
| 3   | Fallback if ADR denied | Presigned `PutObjectCommand` URL plus a mandatory `HeadObject` size check before preview (and matching client `PUT` + CORS `PUT`).                                                                                                                                                                                                                                                                                               | Keeps the feature shippable without the package, but the policy path is preferred.                                                                           |
| 4   | Object key             | `imports/<actorUserId>/<uuid>/<sanitized-filename>`; the UUID prevents overwrite; the filename keeps a safe extension.                                                                                                                                                                                                                                                                                                           | Namespaced by actor, unguessable, and format-detectable.                                                                                                     |
| 5   | Key ownership          | Preview/commit require `objectKey` to start with `imports/<actorUserId>/`; a different actor's key returns `404 object_not_found`, never read.                                                                                                                                                                                                                                                                                   | Prevents cross-tenant object reads without confirming existence.                                                                                             |
| 6   | Cap                    | Sync upload policy: `1 <= size <= 10_000_000` bytes (`minBytes = 1`). Background-tier / larger upload caps are deferred to #227 / #240.                                                                                                                                                                                                                                                                                          | Matches the existing sync import cap and avoids issuing policies larger than `/import` accepts.                                                              |
| 7   | Content types          | Allow `text/csv`, `text/tab-separated-values`, `application/json`, `application/x-ndjson`, `application/jsonl`, and matching extensions (`.csv`, `.tsv`, `.json`, `.ndjson`, `.jsonl`). Empty or `application/octet-stream` (plus OS CSV/TSV types like `application/vnd.ms-excel` for `.csv` or `text/plain` for `.csv`/`.tsv`) canonicalize from the extension before signing; incompatible extension/type pairs are rejected. | Browsers often omit `File.type` for `.csv`/`.tsv`/`.ndjson`/`.jsonl`; canonicalizing server-side ensures the policy matches the POSTed `Content-Type` field. |
| 8   | TTL                    | Upload policy expires in 10 minutes.                                                                                                                                                                                                                                                                                                                                                                                             | Long enough for a slow upload, short enough to limit abuse.                                                                                                  |
| 9   | Bucket privacy         | Private bucket; no public read; downloads use short-lived GET URLs only.                                                                                                                                                                                                                                                                                                                                                         | Catalog files can contain pricing and supplier data.                                                                                                         |
| 10  | Lifecycle              | Abandoned `imports/` objects expire via a `Days: 1` (`NoncurrentVersionExpiration: 1`) bucket lifecycle rule (effective ~24–48 hours due to S3 midnight UTC rounding and async execution).                                                                                                                                                                                                                                       | A preview that is never committed must not leave the object forever, and noncurrent versions must not linger if versioning is enabled.                       |
| 11  | Server verification    | `HeadObject` first, then a bounded stream download + strict UTF-8 decoding. Never trust the client's size or content type.                                                                                                                                                                                                                                                                                                       | The policy is a first gate; the server is the authority.                                                                                                     |
| 12  | Replay before cleanup  | On `mode=commit`, validate key ownership & `confirm`, verify `previewToken`, and check committed audit replay **before** calling `HeadObject`/`downloadFileBounded`.                                                                                                                                                                                                                                                             | A lost-response retry must still succeed after commit cleanup deletes the object.                                                                            |
| 13  | Cleanup on commit      | Delete the object after a successful commit, best-effort; a delete failure must not fail the commit.                                                                                                                                                                                                                                                                                                                             | The catalog write is the source of truth; lifecycle cleans up a failed delete.                                                                               |
| 14  | Cleanup on failure     | Keep the object on validation/commit failure so the operator can retry; lifecycle removes it after 24 hours.                                                                                                                                                                                                                                                                                                                     | Retrying a failed preview should not require a re-upload.                                                                                                    |
| 15  | Backward compatibility | Keep the multipart branch for `multipart/form-data` and files ≤10 MB.                                                                                                                                                                                                                                                                                                                                                            | Existing API clients and local workflows keep working; the UI uses presigned.                                                                                |
| 16  | Fallback boundary      | Automatic multipart fallback in the wizard **only** for `file.size <= 4_000_000` when storage is unavailable (`503` or upload transport failure), with a visible warning. Commit uses the same transport that previewed (`previewTransport`).                                                                                                                                                                                    | Stays safely under Vercel's ~4.5 MB request limit and never claims success for a larger failed upload.                                                       |
| 17  | Audit                  | Both `catalog.import.preview` and `catalog.import.commit` audit rows record `transport: "presigned"` or `"multipart"` and `objectKeyHash` (SHA-256 of the key, never the key itself).                                                                                                                                                                                                                                            | Distinguishes transports without leaking a storage path.                                                                                                     |

## 4. API contract

### 4.1 Upload intent

`POST /api/v1/admin/products/import/upload`

Auth: `catalog:manage`.

Request:

```json
{
  "filename": "catalog.csv",
  "contentType": "text/csv",
  "size": 7340032
}
```

`contentType` may be omitted, `""`, or `"application/octet-stream"`; the server
canonicalizes it from the validated filename extension before signing.

Response `200`:

```json
{
  "data": {
    "objectKey": "imports/<actor>/<uuid>/catalog.csv",
    "upload": {
      "url": "http://localhost:9002/commerce-deliverables",
      "fields": {
        "key": "imports/...",
        "Content-Type": "text/csv",
        "policy": "...",
        "x-amz-algorithm": "...",
        "x-amz-credential": "...",
        "x-amz-date": "...",
        "x-amz-signature": "..."
      }
    },
    "expiresAt": "2026-12-11T03:00:00.000Z",
    "maxBytes": 10000000
  }
}
```

Errors (thrown as explicit `ApiError` codes rather than generic Zod `validation_error`):

| Status | Code                   | When                                                              |
| ------ | ---------------------- | ----------------------------------------------------------------- |
| 400    | `invalid_filename`     | Empty, too long, path separators, `..`, or unsupported extension. |
| 400    | `invalid_content_type` | Disallowed type or incompatible with the filename extension.      |
| 400    | `invalid_size`         | Not a positive integer (`1 <= size <= 10_000_000`).               |
| 403    | `forbidden`            | Missing `catalog:manage`.                                         |
| 503    | `storage_unavailable`  | The bucket cannot be reached or the policy cannot be signed.      |

### 4.2 Preview / commit by object key

`POST /api/v1/admin/products/import?mode=preview`

```json
{ "objectKey": "imports/<actor>/<uuid>/catalog.csv" }
```

`POST /api/v1/admin/products/import?mode=commit`

```json
{
  "objectKey": "imports/<actor>/<uuid>/catalog.csv",
  "previewToken": "<signed token>",
  "confirm": true,
  "confirmDeactivations": true
}
```

The server:

1. Dispatches on the normalized media type (`content-type` before `;`):
   - `multipart/form-data` → the current file path (`confirm === "1"`).
   - `application/json` → the object-key path (`confirm === true`).
   - Anything else → `415 unsupported_media_type`.
2. For JSON, validates `objectKey` (`400 object_key_required`, `400 invalid_object_key`, or `404 object_not_found` if it belongs to a different actor).
3. For JSON `mode=commit`:
   - Requires `confirm === true` (`400 confirm_required`).
   - Decodes & verifies `previewToken` (`actorId === user.id`, `token.format === keyFormat`, non-empty `planHash`; checks `inventory:manage` if `token.requiresInventory`).
   - Checks `findCommittedImport` using `(user.id, token.fileHash, token.format, token.jti)` **before** touching object storage so a lost-response retry replays cleanly after object deletion.
4. If not already replayed (and for `mode=preview`):
   - Calls `storageService.getObjectInfo(key)` (non-404 storage errors map to `503 storage_unavailable`).
   - Rejects a missing object (`404 object_not_found`) or a size above `MAX_IMPORT_BYTES` (`413 object_too_large`).
   - Calls `storageService.downloadFileBounded(key, MAX_IMPORT_BYTES)` (mapping 404 to `object_not_found`, oversized stream to `413 object_too_large`, other storage errors to `503 storage_unavailable`) and decodes UTF-8 strictly (`TextDecoder("utf-8", { fatal: true })` → `400 invalid_encoding` on invalid UTF-8).
5. Runs the same preview/commit service as the multipart path, recording `transport` and `objectKeyHash` on both `catalog.import.preview` and `catalog.import.commit`.
6. On successful non-replayed commit, deletes the object best-effort (`storageService.deleteFile(key).catch(() => {})`).

## 5. Implementation phases

### Phase 0 — ADR and dependency

Files:

- new `docs/adr/ADR-045-presigned-catalog-import-uploads.md`
- `docs/adr/README.md`
- `package.json`, `package-lock.json`

Content of ADR-045:

- Context: Vercel's function request limit is below the 10 MB import cap.
- Decision: presigned POST policy for direct browser uploads; private bucket;
  10-minute TTL; 24-hour lifecycle; server-side `HeadObject` + bounded download.
- Dependency: `@aws-sdk/s3-presigned-post`, matching `@aws-sdk/client-s3` (`^3.1182.0`).
- Fallback: multipart for small files (≤4 MB); presigned PUT + `HeadObject` + PUT CORS only if the package is rejected.
- Consequences: bucket CORS, 24 h lifecycle, and CSP upload origin allowance become deployment prerequisites.

Install:

```bash
npm install @aws-sdk/s3-presigned-post@^3.1182.0
```

### Phase 1 — storage service & CSP upload origin

Files:

- `src/modules/storage/service.ts`
- `src/modules/storage/types.ts`
- `src/infrastructure/security/csp.ts`
- `src/middleware.ts`

Storage additions:

1. `StorageObjectTooLargeError`, `StorageObjectNotFoundError`, `StorageUnavailableError` (safe codes, never embedding object keys or credentials).
2. `buildPresignedUploadParams(input)` (pure helper for unit tests) and `createPresignedUpload(input)`:
   - `ensureBucketExists(bucket)` — only attempt `CreateBucketCommand` on missing-bucket (`NotFound`/`NoSuchBucket`/404), never masking connectivity/auth errors.
   - `createPresignedPost(this.client, { Bucket, Key, Expires, Fields: { "Content-Type": ... }, Conditions: [["content-length-range", min, max], ["eq", "$Content-Type", contentType]] })` with `minBytes = input.minBytes ?? 1`, `expiresInSeconds = input.expiresInSeconds ?? 600`.
   - Return `url`, `fields`, `expiresAt`, `bucket`.
3. `getObjectInfo(key, bucket?)`:
   - Return `null` ONLY on 404 / `NotFound` / `NoSuchKey`.
   - Rethrow connectivity/auth/5xx failures so callers return `503 storage_unavailable` instead of `404 object_not_found`.
4. `downloadFileBounded(key, maxBytes, bucket?)`:
   - `GetObjectCommand`; map 404/`NoSuchKey` to `StorageObjectNotFoundError`.
   - Check `ContentLength > maxBytes` before reading.
   - Read stream chunks, cancelling and throwing `StorageObjectTooLargeError` if running byte total exceeds `maxBytes`.
5. Keep `downloadFile` unbroken for existing callers.

CSP additions:

- Add pure helper `resolveS3Origin(s3Endpoint, bucketName, forcePathStyle)` (or compute in `buildContentSecurityPolicy`) so when `S3_FORCE_PATH_STYLE === "false"` and `S3_BUCKET_NAME` is configured, `https://<bucket>.<host>` is included in `connect-src` and `img-src` alongside path-style `s3Endpoint`.
- Pass `s3BucketName: process.env.S3_BUCKET_NAME` and `s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false"` from `src/middleware.ts` (both env vars are already registered in `src/modules/settings/registry.ts`).

### Phase 2 — object-key & content-type helper

New file: `src/modules/catalog/import/object-key.ts`

```ts
export interface ImportObjectKey {
  actorId: string;
  uuid: string;
  filename: string;
  extension: ImportExtension;
  format: ImportFormat;
}

export function sanitizeImportFilename(
  filename: string,
): { filename: string; extension: ImportExtension } | null;
export function canonicalizeImportContentType(
  contentType: string | undefined,
  extension: ImportExtension,
): string | null;
export function buildImportObjectKey(actorId: string, filename: string): string;
export function parseImportObjectKey(key: string): ImportObjectKey | null;
export function isImportKeyForActor(key: string, actorId: string): boolean;
export function hashObjectKey(key: string): string;
```

Rules:

- Reject `/`, `\`, `..`, NUL, control chars, leading dots, empty filename, or empty stem before extension (`".csv"`).
- Sanitize stem characters outside `[A-Za-z0-9._-]` to `-` (collapsing runs), cap total sanitized filename at 120 chars while preserving `.<ext>`, lowercase extension.
- Supported extensions: `csv`, `tsv`, `json`, `ndjson`, `jsonl`.
- Strict key regex: `^imports/([0-9a-f-]{36})/([0-9a-f-]{36})/([A-Za-z0-9][A-Za-z0-9._-]{0,119}\.(?:csv|tsv|json|ndjson|jsonl))$` (case-insensitive UUID match).
- `canonicalizeImportContentType`:
  - Canonical map: `csv` → `text/csv`, `tsv` → `text/tab-separated-values`, `json` → `application/json`, `ndjson` → `application/x-ndjson`, `jsonl` → `application/x-ndjson`.
  - If `contentType` is empty or `application/octet-stream`, return canonical type for `extension`.
  - Also accept common browser CSV/TSV/JSONL variants (`application/vnd.ms-excel` / `text/plain` for `csv`, `text/plain` for `tsv`, `application/jsonl` for `ndjson`/`jsonl`, `text/json` for `json`) and canonicalize/allow per extension; reject mismatched pairs (e.g. `.csv` + `application/json`) or disallowed types (`image/png`, `text/html`).

### Phase 3 — upload-intent route & OpenAPI

New file: `src/app/api/v1/admin/products/import/upload/route.ts`
Update: `src/modules/api/openapi.ts`, `src/modules/api/agent-spec.ts`

1. `requireApiUser` + `requireCapability(user, "catalog:manage")`.
2. `readJson(request)` (1 MB cap).
3. Validate `filename`, `contentType`, and `size` explicitly with `ApiError(400, ...)` (`invalid_filename`, `invalid_content_type`, `invalid_size`). Enforce `1 <= size <= MAX_IMPORT_BYTES` (10,000,000). Never accept client-supplied `maxBytes`. Larger/background caps belong to `#227` / `#240`.
4. Build the key and call `storageService.createPresignedUpload` (`minBytes: 1, maxBytes: MAX_IMPORT_BYTES, expiresInSeconds: 600`).
5. Return `{ data: { objectKey, upload: { url, fields }, expiresAt, maxBytes: MAX_IMPORT_BYTES } }`.
6. Map storage failures to `503 storage_unavailable` without leaking endpoint credentials or bucket policy.
7. Document `POST /api/v1/admin/products/import/upload` and update `POST /api/v1/admin/products/import` in `src/modules/api/openapi.ts` (required by `tests/unit/openapi-spec.test.ts`) and `src/modules/api/agent-spec.ts`.

### Phase 4 — import route & service dispatch

Files:

- `src/app/api/v1/admin/products/import/route.ts`
- `src/modules/catalog/import/service.ts`

Changes:

1. Export `findCommittedImport` (or `recoverCommittedImport`) from `src/modules/catalog/import/service.ts`, and accept optional `{ transport?: "presigned" | "multipart"; objectKeyHash?: string }` in `commitCatalogImport` so `catalog.import.commit` records transport and key hash alongside `catalog.import.preview`.
2. In `route.ts`, normalize `content-type` media type before `;`.
   - `multipart/form-data`: existing bounded multipart path (`confirm === "1"`, `transport: "multipart"`).
   - `application/json`:
     - Parse JSON with `readJson(request)`.
     - Validate `objectKey`: missing → `400 object_key_required`; malformed → `400 invalid_object_key`; wrong actor → `404 object_not_found`.
     - If `mode === "commit"`:
       1. Require `body.confirm === true` (`400 confirm_required`).
       2. Decode & verify `previewToken` (`actorId === user.id`, `format === parsedKey.format`, non-empty `planHash`, check `inventory:manage` if `token.requiresInventory`).
       3. Check `recoverCommittedImport({ actorId: user.id, fileHash: token.fileHash, format: token.format, previewId: token.jti })` **before** calling storage; if found, return `{ data: replayed }`.
     - Read object from storage once (`getObjectInfo` + `downloadFileBounded`), enforcing `MAX_IMPORT_BYTES`, mapping missing → `404 object_not_found`, oversized → `413 object_too_large`, storage error → `503 storage_unavailable`, and invalid UTF-8 → `400 invalid_encoding`.
     - Run preview or commit once; on `ok: true` non-replayed commit, call `storageService.deleteFile(objectKey).catch(() => {})`.
   - Anything else → `415 unsupported_media_type`.

### Phase 5 — client transport

File: `src/modules/catalog/import/client.ts`

- Expose `code?: string` on `CatalogImportRequestError` and `CatalogImportStorageError`.
- Add `MAX_MULTIPART_FALLBACK_BYTES = 4_000_000`.
- Add `requestImportUpload(file)`, `uploadImportFile(intent, file)`, `previewCatalogObject(objectKey)`, `commitCatalogObject(input)`.
- `uploadImportFile` builds `FormData` with every `intent.upload.fields` entry first (including the server-canonicalized `Content-Type`) and appends `file` last. Any network/CORS error or non-OK S3 response throws `CatalogImportStorageError`.
- Parse `{ error: { code, message } }` into `CatalogImportRequestError(message, code)`.

### Phase 6 — wizard & i18n

Files:

- `src/components/catalog/catalog-import-wizard.tsx`
- `messages/en.json`
- `messages/es-MX.json`

Changes:

1. Reject empty 0-byte files (`file.size === 0`) immediately with a localized message (`importFileEmpty`).
2. Store `previewTransport: "presigned" | "multipart" | null` and `previewObjectKey: string | null` alongside `previewFile` and `selectedFileRef`.
3. On Preview:
   - Attempt presigned upload (`requestImportUpload` → `uploadImportFile`) then `previewCatalogObject(objectKey)`. Show indeterminate uploading/previewing state (`busy` + localized status text).
   - If `requestImportUpload` fails with `503 storage_unavailable` or `uploadImportFile` fails with `CatalogImportStorageError`:
     - If `selected.size <= MAX_MULTIPART_FALLBACK_BYTES`: automatically fall back to `previewCatalogFile(selected)` (multipart), set `previewTransport = "multipart"`, and show a non-blocking warning (`Alert tone="warning"`).
     - If `selected.size > MAX_MULTIPART_FALLBACK_BYTES`: show the storage error (`Alert tone="danger"`) and do **not** fall back or pretend it succeeded.
   - Cache `uploadedObjectKey` for the currently selected file if `previewCatalogObject` fails due to a transient API issue? Even simpler: keep `objectKey` once uploaded for the current `selected` file so retrying Preview does not unnecessarily re-upload, unless `object_not_found` clears it.
4. On Commit:
   - Use `commitCatalogObject` if `previewTransport === "presigned"`, or `commitCatalogFile` if `previewTransport === "multipart"`.
   - If the response is `200` with `committed.ok === false` and `committed.issues.some((i) => i.code === "preview_stale")` (or `CatalogImportRequestError` with `code === "preview_stale"`), automatically re-preview the same `objectKey` (or same `file` for multipart) without re-uploading, showing the updated classification and a stale-plan notice.
   - If `object_not_found` is returned during preview or commit, clear `preview`, `previewFile`, `previewObjectKey`, and `previewTransport`, and show a localized re-upload prompt.
   - On `committed.ok === true`, clear `preview`, `previewFile`, `previewObjectKey`, `previewTransport`, and refresh the router.
5. Design system & i18n:
   - Reuse `@/components/ui/alert`, `@/components/ui/button`, `@/components/ui/checkbox` (no new raw elements).
   - Add matching keys to `messages/en.json` and `messages/es-MX.json` with identical placeholders.

### Phase 7 — CORS, lifecycle, and local/CI storage

Files:

- `docker-compose.yml`
- new `docker/minio/cors.json` (reference S3/R2 bucket CORS policy)
- new `scripts/storage/init-minio.mjs` or `minio-init` compose container (creates `commerce-deliverables` + applies 24h `imports/` lifecycle rule)
- `.github/workflows/ci.yml` (wait for `minio-init` / run lifecycle init before integration & E2E tests)
- `docs/operations/DEPLOYMENT.md`
- `docs/guides/SANDBOX-TOOLCHAINS.md`

Details:

- **MinIO (`docker-compose.yml`):** Set `MINIO_API_CORS_ALLOW_ORIGIN: "http://localhost:3000,http://127.0.0.1:3000"` on `minio` (MinIO configures CORS via server env rather than S3 `PutBucketCors`), include `commerce-deliverables` in `MINIO_DEFAULT_BUCKETS: "commerce,commerce-deliverables"`, and run `minio-init` (or `mc ilm rule add` / `PutBucketLifecycleConfiguration`) to set the 24-hour expiration rule on prefix `imports/`.
- **Production AWS S3 (`docker/minio/cors.json` + `DEPLOYMENT.md`):** Document the bucket CORS rule (`AllowedMethods: ["POST"]`, `AllowedOrigins: ["https://<production-origin>"]`, `AllowedHeaders: ["*"]`, `ExposeHeaders: ["ETag"]`) and `imports/` lifecycle rule (`Days: 1`, `NoncurrentVersionExpiration: 1`, effective ~24–48 hours). Cloudflare R2 presigned `PUT` support is tracked in `#244`.
- **Sandbox (`SANDBOX-TOOLCHAINS.md`):** Document `s3rver` stub limitations regarding presigned POST policies / CORS preflight vs real MinIO.

### Phase 8 — docs and evidence

- `docs/adr/ADR-045-presigned-catalog-import-uploads.md` and `docs/adr/README.md`.
- `docs/architecture/INTEGRATIONS.md`: presigned upload flow and private bucket.
- `docs/operations/DEPLOYMENT.md`: CORS, 24 h `imports/` lifecycle, 10-minute TTL, and CSP origin requirement.
- `docs/domains/catalog-inventory.md`: presigned + multipart transport, object-key prefix, replay-before-cleanup.
- `docs/specs/ADMIN_SPEC.md`: upload-intent capability, 4 MB fallback threshold.
- `src/modules/api/openapi.ts`, `src/modules/api/agent-spec.ts`.
- Evidence: presigned POST upload, `HeadObject` size, preview JSON, commit counts, and object-deleted check.

## 6. Edge cases

| Case                                                    | Required behavior                                                                                                      |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| File is 9 MB                                            | Upload intent succeeds; preview re-checks the object size and parses.                                                  |
| File is 0 bytes                                         | Client rejects before upload; upload intent returns `400 invalid_size`; policy `minBytes=1` rejects 0-byte POST.       |
| File is 11 MB                                           | Upload intent rejects `400 invalid_size`; no policy is issued.                                                         |
| Client lies about `size` and uploads 11 MB              | The policy's `content-length-range` rejects the upload at storage.                                                     |
| Client lies about `contentType`                         | The policy's `eq $Content-Type` condition rejects it.                                                                  |
| Browser reports `File.type === ""` or `octet-stream`    | Server canonicalizes from the extension before signing; client sends signed `fields["Content-Type"]`.                  |
| Client uploads `.txt` renamed `.csv`                    | Extension allowlist accepts `.csv`; parser rejects invalid content.                                                    |
| Object contains invalid UTF-8 bytes                     | Strict UTF-8 decode rejects with `400 invalid_encoding`.                                                               |
| Object key from another actor                           | `404 object_not_found` (do not reveal that it exists).                                                                 |
| Object key malformed or traversal                       | `400 invalid_object_key`.                                                                                              |
| Object missing/expired                                  | `404 object_not_found`; UI clears stale preview/key and asks for a new upload.                                         |
| Lost commit response retry after cleanup deleted object | Authenticated `previewToken` + `findCommittedImport` runs before `HeadObject`; returns `{ ok: true, replayed: true }`. |
| `commit` returns HTTP 200 `preview_stale`               | Wizard detects `issue.code === "preview_stale"` and re-previews the same object key without re-uploading.              |
| Object larger than the cap                              | `413 object_too_large` from `HeadObject` or bounded download.                                                          |
| `ContentLength` missing on `HeadObject`                 | Bounded download still enforces `MAX_IMPORT_BYTES`.                                                                    |
| Storage is down                                         | `getObjectInfo` rethrows non-404 → `503 storage_unavailable`; no catalog writes.                                       |
| Policy expires during a slow upload                     | Storage returns 403; UI handles `CatalogImportStorageError` (fallback if ≤4 MB, error if >4 MB).                       |
| Preview via multipart fallback (≤4 MB), then commit     | Wizard tracks `previewTransport === "multipart"` and commits via multipart too.                                        |
| Direct API client sends JSON without `objectKey`        | `400 object_key_required`.                                                                                             |
| Direct API client sends `multipart/form-data`           | Existing behavior, including the 10 MB cap.                                                                            |
| Unsupported `Content-Type` on `/import`                 | `415 unsupported_media_type`.                                                                                          |

## 7. Test matrix

| Layer       | Test                                                                                                                             | Asserts                                                                                                                                                                                                       |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | new `tests/unit/catalog-import-object-key.test.ts`                                                                               | Build/parse, actor prefix, traversal rejection, extension allowlist, sanitization, `Content-Type` canonicalization.                                                                                           |
| Unit        | new `tests/unit/storage-presign.test.ts`                                                                                         | Pure policy conditions include `content-length-range` (1..maxBytes) and `eq $Content-Type`, TTL, no credentials returned.                                                                                     |
| Unit        | `tests/unit/csp-middleware.test.ts` & `tests/unit/csp.test.ts` (extend)                                                          | Derived upload origin in `connect-src` for both path-style and virtual-hosted (`S3_FORCE_PATH_STYLE=false`).                                                                                                  |
| Integration | new `tests/integration/catalog-import-upload.test.ts`                                                                            | Upload intent → presigned POST to storage → `HeadObject` → preview → commit → object deleted; replay after delete; 11 MB / wrong-type rejection; wrong-actor key rejected; `503 storage_unavailable` mapping. |
| Integration | `tests/integration/storage.test.ts` (extend)                                                                                     | `downloadFileBounded` rejects an oversized object and accepts an exact-cap object.                                                                                                                            |
| Integration | `tests/integration/catalog-import.test.ts` (extend)                                                                              | Service path is identical for presigned and multipart; `transport` and `objectKeyHash` recorded in audit rows.                                                                                                |
| E2E         | `tests/e2e/admin-product-import.spec.ts` (extend)                                                                                | Browser uploads through presigned policy (CORS), previews, commits, and verifies product in DB + object deleted.                                                                                              |
| E2E         | new `tests/e2e/admin-product-import-fallback.spec.ts`                                                                            | Intercept `POST .../import/upload` with 503: ≤4 MB file falls back to multipart (preview + commit) and imports; >4 MB file shows storage error and does not pretend to succeed.                               |
| Static      | `npm run typecheck`, `npm run lint`, `npm run catalog:check`, `npm run audit:design-system -- --error`, `npm run audit:settings` | Types, lint, OpenAPI, i18n, settings, and design-system compliance.                                                                                                                                           |

Focused commands:

```bash
npx vitest run tests/unit/catalog-import-object-key.test.ts tests/unit/storage-presign.test.ts tests/unit/csp-middleware.test.ts tests/unit/csp.test.ts tests/unit/openapi-spec.test.ts tests/unit/i18n.test.ts
npx vitest run tests/integration/catalog-import-upload.test.ts tests/integration/storage.test.ts tests/integration/catalog-import.test.ts
npx playwright test tests/e2e/admin-product-import.spec.ts tests/e2e/admin-product-import-fallback.spec.ts
npm run typecheck && npm run lint
```

Final gate: `npm run verify` once the PR is otherwise clean.

## 8. Security

- The presigned policy is scoped to one key, one canonicalized content type, `1..10_000_000` bytes, and ten minutes.
- The key is unguessable and namespaced by actor; preview/commit re-check the prefix.
- The bucket stays private. No public read, no public list.
- The server never trusts the client's size or content type; `HeadObject` and a bounded download are the authority.
- The object key is never logged or returned in an error message; audit rows store `objectKeyHash` (SHA-256).
- `catalog:manage` is required for the upload intent and for preview/commit; GH-213a's `inventory:manage` check still applies at preview/commit.
- A failed upload or preview leaves no catalog writes. A successful commit deletes the object best-effort.
- Do not add a second S3 credential set or expose `S3_SECRET_ACCESS_KEY` to the browser.

## 9. Rollout and rollback

- **Deployment order:** apply the bucket CORS and lifecycle rules first, then deploy the upload-intent route and the wizard.
- No database migration.
- The multipart branch stays; rolling back the UI to multipart is a code rollback, not a data rollback.
- The `imports/` prefix and 24-hour lifecycle can remain after a rollback; they are additive and harmless.

## 10. Definition of done

- `IMP-TR-AC-01`: An admin uploads a 9 MB CSV directly to MinIO/S3 through a presigned POST; the Next.js function receives only the object key.
- `IMP-TR-AC-02`: The policy enforces the 1–10 MB range and the content type; an 11 MB or wrong-type upload is rejected by storage.
- `IMP-TR-AC-03`: Preview/commit reject a missing, oversized, malformed, or another actor's object key with the documented codes and no catalog writes.
- `IMP-TR-AC-04`: The server re-checks the object size with `HeadObject` and a bounded download; the client's size is never trusted.
- `IMP-TR-AC-05`: A successful commit deletes the object; a failed commit keeps it for retry; lost-response retry replays from audit; lifecycle expires abandoned objects.
- `IMP-TR-AC-06`: The multipart path still works for small files and direct API clients; the route dispatches on `Content-Type`.
- `IMP-TR-AC-07`: The wizard falls back to multipart only for ≤4 MB files and never claims success for a larger failed upload.
- `IMP-TR-AC-08`: CORS and lifecycle are documented and applied to local MinIO and production S3.
- `IMP-TR-AC-09`: The new dependency is recorded in ADR-045 and the ADR index.
- `IMP-TR-AC-10`: Focused tests, typecheck, lint, and the presigned E2E pass; the CI full gate is green on the final commit.
