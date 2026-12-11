# GH-213b — Presigned upload transport for catalog imports

- **Parent issue:** [#213](https://github.com/jtanori/com/issues/213)
- **Status:** Planned — not implemented
- **Depends on:** GH-213a (classification, plan hash, and the JSON commit contract)
- **Unblocks:** GH-213c (background jobs), which reuses the object-key transport
- **Record:** GitHub #213 is the system of record (ADR-037). This file is
  implementation scratch while #213 is open.

## 1. Outcome

The admin import wizard uploads the catalog file **directly to S3/MinIO** with a
short-lived presigned request. The Next.js function receives only an object key,
not the file body. This removes Vercel's ~4.5 MB function request limit from the
import path and lets the existing 10 MB import cap (and GH-213c's larger
background cap) be enforced by object storage and re-checked by the server.

The multipart transport stays available for small files and direct API clients.
The route dispatches on `Content-Type`, so the change is additive.

## 2. What exists today (verified)

| Concern          | Current behavior                                                                                                                                                            |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Import route     | `POST /api/v1/admin/products/import` accepts `multipart/form-data`, reads the whole body with `readBoundedRequestBytes`, and reconstructs a `Request` to call `formData()`. |
| Caps             | `MAX_IMPORT_BYTES = 10_000_000`; `MAX_IMPORT_REQUEST_BYTES = 11_000_000`. Vercel rejects a function request above ~4.5 MB before this code runs.                            |
| Storage          | `src/modules/storage/service.ts` has `uploadFile`, `downloadFile`, `getObjectInfo`, `getSignedDownloadUrl`, and `deleteFile`. It has **no upload presign**.                 |
| SDKs             | `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` are installed. `@aws-sdk/s3-presigned-post` is **not** installed.                                                  |
| Storage config   | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`.                                                            |
| Local/CI storage | CI starts MinIO on `localhost:9002` and runs `tests/integration/storage.test.ts`.                                                                                           |
| Client transport | `src/modules/catalog/import/client.ts` always sends `FormData` with the `File`.                                                                                             |
| Wizard           | `src/components/catalog/catalog-import-wizard.tsx` owns file selection, preview/commit state, and stale-response guards.                                                    |

The v1 plan already chose a presigned **POST policy** with a 0–10 MB
`content-length-range`. This track implements that choice.

## 3. Decisions locked for this track

| #   | Decision               | Choice                                                                                                                                                                                      | Reason                                                                                                                    |
| --- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| 1   | Upload mechanism       | Presigned **POST policy** with `content-length-range`, not a presigned PUT.                                                                                                                 | A POST policy enforces the size range at storage time; a PUT cannot reliably enforce a browser-supplied `Content-Length`. |
| 2   | Dependency             | Add `@aws-sdk/s3-presigned-post` at the same version family as `@aws-sdk/client-s3` and record it in a new ADR (ADR-045).                                                                   | AGENTS requires an ADR for a new dependency. The package is the official AWS implementation of the chosen policy.         |
| 3   | Fallback if ADR denied | Presigned `PutObjectCommand` URL plus a mandatory `HeadObject` size check before preview; the upload itself is not size-capped.                                                             | Keeps the feature shippable without the package, but the policy path is preferred.                                        |
| 4   | Object key             | `imports/<actorUserId>/<uuid>/<sanitized-filename>`; the UUID prevents overwrite; the filename keeps a safe extension.                                                                      | Namespaced by actor, unguessable, and format-detectable.                                                                  |
| 5   | Key ownership          | Preview/commit require `objectKey` to start with `imports/<actorUserId>/`; a different actor's key is a 404/403, never read.                                                                | Prevents cross-tenant object reads.                                                                                       |
| 6   | Cap                    | Sync upload policy: `0 < size <= 10,000,000` bytes. Background (GH-213c): a separate, larger cap.                                                                                           | Matches the existing import cap and keeps the policy honest.                                                              |
| 7   | Content types          | Allow `text/csv`, `text/tab-separated-values`, `application/json`, `application/x-ndjson`, `application/jsonl`, and the matching extensions (`.csv`, `.tsv`, `.json`, `.ndjson`, `.jsonl`). | The policy constrains the content type; the server still detects the format from the key.                                 |
| 8   | TTL                    | Upload policy expires in 10 minutes.                                                                                                                                                        | Long enough for a slow upload, short enough to limit abuse.                                                               |
| 9   | Bucket privacy         | Private bucket; no public read; downloads use short-lived GET URLs only.                                                                                                                    | Catalog files can contain pricing and supplier data.                                                                      |
| 10  | Lifecycle              | Abandoned `imports/` objects expire after 24 hours (bucket lifecycle rule).                                                                                                                 | A preview that is never committed must not leave the object forever.                                                      |
| 11  | Server verification    | `HeadObject` first, then a bounded stream download. Never trust the client's size or content type.                                                                                          | The policy is a first gate; the server is the authority.                                                                  |
| 12  | Cleanup on commit      | Delete the object after a successful commit, best-effort; a delete failure must not fail the commit.                                                                                        | The catalog write is the source of truth; lifecycle cleans up a failed delete.                                            |
| 13  | Cleanup on failure     | Keep the object on validation/commit failure so the operator can retry; lifecycle removes it after 24 hours.                                                                                | Retrying a failed preview should not require a re-upload.                                                                 |
| 14  | Backward compatibility | Keep the multipart branch for `multipart/form-data` and files ≤10 MB.                                                                                                                       | Existing API clients and local workflows keep working; the UI uses presigned.                                             |
| 15  | Local development      | MinIO is the local object store; if it is unavailable, the wizard falls back to multipart for files ≤4 MB and shows a storage warning.                                                      | Local dev should not require S3, but the fallback must never pretend a large upload worked.                               |
| 16  | Audit                  | Preview/commit audit rows keep the file hash and counts; add `transport: "presigned"                                                                                                        | "multipart"` and the object key hash (not the key itself).                                                                | Distinguishes transports without leaking a storage path. |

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

Errors:

| Status | Code                   | When                                                         |
| ------ | ---------------------- | ------------------------------------------------------------ |
| 400    | `invalid_filename`     | Empty, too long, path separators, or unsupported extension.  |
| 400    | `invalid_content_type` | Not in the allowlist.                                        |
| 400    | `invalid_size`         | Not a positive integer or above the cap.                     |
| 403    | `forbidden`            | Missing `catalog:manage`.                                    |
| 503    | `storage_unavailable`  | The bucket cannot be reached or the policy cannot be signed. |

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

1. Validates the key shape and actor prefix.
2. Calls `storageService.getObjectInfo(key)`.
3. Rejects a missing object (`404 object_not_found`), a size above the cap
   (`413 object_too_large`), or a disallowed extension/content type.
4. Calls a bounded download (`downloadFileBounded`) and decodes UTF-8.
5. Runs the same preview/commit service as the multipart path.
6. Deletes the object after a successful commit.

The existing multipart branch remains:

- `Content-Type: multipart/form-data` → the current file path.
- `Content-Type: application/json` → the object-key path.
- Anything else → `415 unsupported_media_type`.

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
- Dependency: `@aws-sdk/s3-presigned-post`, matching the existing AWS SDK version.
- Fallback: multipart for small files; presigned PUT + `HeadObject` only if the
  package is rejected.
- Consequences: bucket CORS and lifecycle become deployment prerequisites.

Then:

```bash
npm install @aws-sdk/s3-presigned-post@^3.1182.0
```

Verify the lockfile resolves the same `@aws-sdk/*` version family as
`@aws-sdk/client-s3`. If it cannot, pin the compatible version and record it in
the ADR.

### Phase 1 — storage service

File: `src/modules/storage/service.ts`
Types: `src/modules/storage/types.ts`

Add:

```ts
export interface PresignedUploadInput {
  key: string;
  contentType: string;
  minBytes?: number;
  maxBytes: number;
  expiresInSeconds?: number;
  bucket?: string;
}

export interface PresignedUpload {
  url: string;
  fields: Record<string, string>;
  expiresAt: Date;
  bucket: string;
}
```

1. `createPresignedUpload(input)`:
   - `ensureBucketExists(bucket)`.
   - `createPresignedPost(this.client, { Bucket, Key, Expires, Fields: { "Content-Type": ... }, Conditions: [["content-length-range", min, max], ["eq", "$Content-Type", contentType]] })`.
   - Return `url` (`${endpoint}/${bucket}` for path-style MinIO; the SDK's
     `url` already handles this), `fields`, and `expiresAt`.
2. `downloadFileBounded(key, maxBytes, bucket?)`:
   - `GetObjectCommand`.
   - If `ContentLength` is present and `> maxBytes`, throw
     `StorageObjectTooLargeError`.
   - Read `Body` with a reader; accumulate chunks and cancel when the running
     total exceeds `maxBytes`.
   - Return a `Buffer`.
   - Do not import the object key into the error message.
3. Keep `downloadFile` for existing callers; implement it through the bounded
   helper only where a cap is required. Do not add a default global cap that
   breaks AI deliverables.
4. Add `StorageObjectTooLargeError` and `StorageObjectNotFoundError` with safe
   codes.

### Phase 2 — object-key helper

New file: `src/modules/catalog/import/object-key.ts`

```ts
export interface ImportObjectKey {
  actorId: string;
  uuid: string;
  filename: string;
  extension: string;
}

export function buildImportObjectKey(actorId: string, filename: string): string;
export function parseImportObjectKey(key: string): ImportObjectKey | null;
export function isImportKeyForActor(key: string, actorId: string): boolean;
```

Rules:

- The filename is sanitized: basename only, `[A-Za-z0-9._-]`, max 120 chars,
  lowercase extension.
- Reject `..`, `/`, `\`, NUL, leading dots, and an empty basename.
- The extension must be one of `csv`, `tsv`, `json`, `ndjson`, `jsonl`.
- The key must match exactly `imports/<uuid actor>/<uuid>/<filename>`; parse with
  a strict regex, not `split("/")` alone.
- Format detection uses the parsed filename extension, never the object metadata
  content type.

Unit tests:

- valid keys for each extension;
- traversal (`../`, `%2e%2e`, backslashes, absolute paths) rejected;
- another actor's key rejected;
- missing UUID rejected;
- a filename with spaces/unicode is sanitized deterministically.

### Phase 3 — upload-intent route

New file: `src/app/api/v1/admin/products/import/upload/route.ts`

1. `requireApiUser` + `requireCapability(user, "catalog:manage")`.
2. Parse the JSON body with the existing API helper (1 MB cap).
3. Validate `filename`, `contentType`, and `size` with Zod.
4. Resolve the allowed cap:
   - sync: `MAX_IMPORT_BYTES`;
   - if a `purpose: "background"` field is present (GH-213c), use the background
     cap and require the same capability;
   - never accept a client-supplied `maxBytes`.
5. Build the key and call `storageService.createPresignedUpload`.
6. Return the object key, URL, fields, expiry, and cap.
7. Map storage failures to `503 storage_unavailable` without leaking endpoint
   credentials or the bucket policy.

The route must not create an audit row for an upload intent (an abandoned upload
is not a catalog action). The preview audit row records the transport.

### Phase 4 — import route dispatch

File: `src/app/api/v1/admin/products/import/route.ts`

Refactor into:

```ts
async function readImportSource(
  request,
  user,
): Promise<{
  text: string;
  filename: string;
  contentType: string;
  transport: "presigned" | "multipart";
  objectKey?: string;
}>;
```

- `multipart/form-data`: the existing bounded body + `formData()` path.
- `application/json`: parse `{ objectKey }`, validate the actor prefix, `HeadObject`,
  check the extension/content type, and bounded-download.
- For the JSON path, the file name is the parsed key filename; the content type
  is the `HeadObject` content type; if it is missing, derive it from the
  extension.
- `mode=preview`: call `previewCatalogImport` (GH-213a classification), audit
  `catalog.import.preview` with `transport` and a hash of the object key.
- `mode=commit`:
  - require `confirm === true` (accept the string `"1"` for the multipart
    branch);
  - require `confirmDeactivations` when GH-213a's preview reports deactivations;
  - decode the token and verify actor/file hash/format/plan hash;
  - call `commitCatalogImport`;
  - on success, `storageService.deleteFile(key).catch(() => {})`.
- Return the standard API envelope.

Do not read the file twice. Read once, compute the hash once, and pass the text
to both preview and commit.

### Phase 5 — client transport

File: `src/modules/catalog/import/client.ts`

Add:

```ts
export interface ImportUploadIntent {
  objectKey;
  upload: { url; fields };
  maxBytes;
}
export function requestImportUpload(file: File): Promise<ImportUploadIntent>;
export async function uploadImportFile(intent, file): Promise<void>;
export function previewCatalogObject(objectKey: string): Promise<ImportPreview>;
export function commitCatalogObject(input): Promise<ImportCommitResult>;
```

- `uploadImportFile` builds a `FormData` with every field from the policy first,
  then appends `file` last. This ordering matters for S3 POST policies.
- It checks the response status; a storage error is a `CatalogImportStorageError`
  (separate from an API error) so the wizard can offer the multipart fallback.
- Keep `previewCatalogFile` / `commitCatalogFile` for the fallback.
- Add a `CatalogImportRequestError` body with `code` so the UI can map
  `object_not_found`, `object_too_large`, `preview_stale`, etc.

### Phase 6 — wizard

File: `src/components/catalog/catalog-import-wizard.tsx`

1. On file select:
   - if `file.size > 4_000_000`, use the presigned path;
   - otherwise use presigned too (consistent path), with a multipart fallback
     button if the storage request fails.
2. Upload progress: show a determinate bar only if `XMLHttpRequest.upload`
   progress is used; `fetch` has no upload progress. Choose one:
   - keep `fetch` and show an indeterminate "Uploading…" state (simpler);
   - use `XMLHttpRequest` for progress (more code). Recommend the indeterminate
     state for v1.
3. After upload, call preview with the object key. Keep the preview/commit file
   identity guard: store the selected file and the object key; a response is
   ignored if either changed.
4. On commit success, clear the selected file and object key, refresh the router.
5. On `preview_stale`, re-preview the same object key and show the new
   classification; do not re-upload.
6. On `object_not_found` (expired/deleted), require a new upload.
7. Show the storage warning and the multipart fallback for files ≤4 MB when
   `storage_unavailable`.
8. Keep the existing localized transport fallback (`t("importError")`) for
   network failures; show API codes/messages for server errors.

### Phase 7 — CORS, lifecycle, and local/CI storage

Files:

- `docker-compose.yml`
- new `docker/minio/cors.json` (or an init command)
- `docs/operations/DEPLOYMENT.md`
- `docs/guides/SANDBOX-TOOLCHAINS.md`

CORS rule (both local MinIO and production S3):

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000", "https://<production-origin>"],
    "AllowedMethods": ["POST"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]
```

- Add a `minio-init` service or an init step that applies this rule to the
  `commerce-deliverables` bucket before tests.
- Lifecycle rule: expire `imports/` after 24 hours.
- Document that a missing CORS rule fails at browser preflight, not at parse,
  and that the multipart fallback does not need CORS.
- Do not weaken the bucket to public read.

### Phase 8 — docs and evidence

- `docs/adr/ADR-045-presigned-catalog-import-uploads.md` and the ADR index.
- `docs/architecture/INTEGRATIONS.md`: the upload flow and the private bucket.
- `docs/operations/DEPLOYMENT.md`: CORS, lifecycle, and the 10-minute TTL.
- `docs/domains/catalog-inventory.md`: the transport and the object-key prefix.
- `docs/specs/ADMIN_SPEC.md`: the upload-intent capability and the fallback.
- `.env.example`: only if a new variable is introduced. Reuse the existing
  `S3_*` values; do not add a second credential set.
- Evidence: a presigned POST upload to MinIO, `HeadObject` size, preview JSON,
  commit counts, and an object-deleted check.

## 6. Edge cases

| Case                                              | Required behavior                                                                 |
| ------------------------------------------------- | --------------------------------------------------------------------------------- |
| File is 9 MB                                      | Upload intent succeeds; preview re-checks the object size and parses.             |
| File is 11 MB                                     | Upload intent rejects `invalid_size`; no policy is issued.                        |
| Client lies about `size` and uploads 11 MB        | The policy's `content-length-range` rejects the upload at storage.                |
| Client lies about `contentType`                   | The policy's `eq $Content-Type` condition rejects it.                             |
| Client uploads a `.txt` renamed `.csv`            | Extension allowlist accepts `.csv`; the parser rejects the content.               |
| Object key from another actor                     | `404 object_not_found` (do not reveal that it exists).                            |
| Object key malformed or traversal                 | `400 invalid_object_key`.                                                         |
| Object missing/expired                            | `404 object_not_found`; the UI asks for a new upload.                             |
| Object larger than the cap                        | `413 object_too_large` from `HeadObject`; no download.                            |
| `ContentLength` missing on `HeadObject`           | Bounded download still enforces the cap.                                          |
| Storage is down                                   | `503 storage_unavailable`; no catalog writes.                                     |
| Policy expires during a slow upload               | Storage returns 403; the UI requests a new intent.                                |
| Upload succeeds, user closes the tab              | Lifecycle deletes the `imports/` object after 24 hours.                           |
| Preview succeeds, commit fails                    | Object is kept for retry; lifecycle cleans it up.                                 |
| Commit succeeds, delete fails                     | Commit still returns success; lifecycle cleans the object.                        |
| Two uploads with the same filename                | Different UUIDs; no overwrite.                                                    |
| CORS missing                                      | Browser preflight fails; the UI shows a storage error and the multipart fallback. |
| Multipart request above ~4.5 MB on Vercel         | Still fails at the platform; the UI must use presigned for that size.             |
| Direct API client sends JSON without `objectKey`  | `400 object_key_required`.                                                        |
| Direct API client sends `multipart/form-data`     | Existing behavior, including the 10 MB cap.                                       |
| Object content type is `application/octet-stream` | Derive the format from the key extension; do not reject solely on metadata.       |

## 7. Test matrix

| Layer       | Test                                                     | Asserts                                                                                                                                                                          |
| ----------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | new `tests/unit/catalog-import-object-key.test.ts`       | Build/parse, actor prefix, traversal rejection, extension allowlist, sanitization.                                                                                               |
| Unit        | new `tests/unit/storage-presign.test.ts`                 | Policy conditions include the size range and content type; TTL; no credentials in the return value.                                                                              |
| Integration | new `tests/integration/catalog-import-upload.test.ts`    | Upload intent → presigned POST to MinIO → `HeadObject` → preview → commit → object deleted; 11 MB policy rejection; another actor's key rejected; `storage_unavailable` mapping. |
| Integration | `tests/integration/storage.test.ts` (extend)             | `downloadFileBounded` rejects an oversized object and accepts an exact-cap object.                                                                                               |
| Integration | `tests/integration/catalog-import.test.ts` (extend)      | The service path is identical for presigned and multipart; the transport is recorded in the audit row.                                                                           |
| E2E         | `tests/e2e/admin-product-import.spec.ts` (extend)        | Browser uploads through the presigned policy (real CORS), previews, commits, and sees the product.                                                                               |
| E2E         | new `tests/e2e/admin-product-import-fallback.spec.ts`    | Intercept `POST .../import/upload` with a 503: a ≤4 MB file falls back to multipart and still imports; a larger file shows the storage error and does not pretend to succeed.    |
| Static      | `npm run typecheck`, `npm run lint`, design-system audit | Types, lint, no new component debt.                                                                                                                                              |

Focused commands:

```bash
npx vitest run tests/unit/catalog-import-object-key.test.ts tests/unit/storage-presign.test.ts
npx vitest run tests/integration/catalog-import-upload.test.ts tests/integration/storage.test.ts tests/integration/catalog-import.test.ts
npx playwright test tests/e2e/admin-product-import.spec.ts tests/e2e/admin-product-import-fallback.spec.ts
npm run typecheck && npm run lint
```

Final gate: `npm run verify` once the PR is otherwise clean.

## 8. Security

- The presigned policy is scoped to one key, one content type, one size range,
  and ten minutes.
- The key is unguessable and namespaced by actor; preview/commit re-check the
  prefix.
- The bucket stays private. No public read, no public list.
- The server never trusts the client's size or content type; `HeadObject` and a
  bounded download are the authority.
- The object key is not a secret, but it is not logged or returned in an error
  message. Audit rows store a hash of the key.
- `catalog:manage` is required for the upload intent and for preview/commit;
  GH-213a's `inventory:manage` check still applies at preview/commit.
- A failed upload or preview leaves no catalog writes. A successful commit
  deletes the object best-effort.
- Do not add a second S3 credential set or expose `S3_SECRET_ACCESS_KEY` to the
  browser. Only the policy signature is returned.

## 9. Rollout and rollback

- **Deployment order:** apply the bucket CORS and lifecycle rules first, then
  deploy the upload-intent route and the wizard. A missing CORS rule makes the
  browser upload fail at preflight.
- No database migration.
- The multipart branch stays; rolling back the UI to multipart is a code
  rollback, not a data rollback.
- The `imports/` prefix and 24-hour lifecycle can remain after a rollback; they
  are additive and harmless.
- If the presigned POST dependency is rejected, the ADR fallback (presigned PUT
  - `HeadObject`) keeps the route contract and the wizard unchanged; only
    `createPresignedUpload` changes.
- Monitor storage 4xx/5xx rates and the object count under `imports/`. A spike in
  4xx usually means an expired policy or a CORS regression.

## 10. Definition of done

- `IMP-TR-AC-01`: An admin uploads a 9 MB CSV directly to MinIO/S3 through a
  presigned POST; the Next.js function receives only the object key.
- `IMP-TR-AC-02`: The policy enforces the 0–10 MB range and the content type;
  an 11 MB or wrong-type upload is rejected by storage.
- `IMP-TR-AC-03`: Preview/commit reject a missing, oversized, malformed, or
  another actor's object key with the documented codes and no catalog writes.
- `IMP-TR-AC-04`: The server re-checks the object size with `HeadObject` and a
  bounded download; the client's size is never trusted.
- `IMP-TR-AC-05`: A successful commit deletes the object; a failed commit keeps
  it for retry; lifecycle expires abandoned objects.
- `IMP-TR-AC-06`: The multipart path still works for small files and direct API
  clients; the route dispatches on `Content-Type`.
- `IMP-TR-AC-07`: The wizard falls back to multipart only for ≤4 MB files and
  never claims success for a larger failed upload.
- `IMP-TR-AC-08`: CORS and lifecycle are documented and applied to local MinIO
  and production S3.
- `IMP-TR-AC-09`: The new dependency is recorded in ADR-045 and the ADR index.
- `IMP-TR-AC-10`: Focused tests, typecheck, lint, and the presigned E2E pass; the
  CI full gate is green on the final commit.

## 11. Service/tooling plan

- **App:** Next.js dev server or the Playwright-managed server.
- **Database:** local Postgres 16 (`docker compose up -d`); migrations and seed
  as usual.
- **Storage:** MinIO on `localhost:9002`, bucket `commerce-deliverables`, CORS
  applied by the init step. Health: `curl -sf http://localhost:9002/minio/health/live`.
- **Browser:** Playwright/Chromium for the CORS preflight and direct upload.
- **Jobs:** not required for this track.
- **Fidelity:** the MinIO round trip proves the policy, key, and content-type
  behavior; it does not prove production S3 bucket policy, so the deployment
  evidence must include the applied CORS/lifecycle rules.
