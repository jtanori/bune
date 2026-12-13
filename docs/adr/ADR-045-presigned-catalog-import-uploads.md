# ADR-045: Presigned Catalog Import Uploads

- **Status:** Accepted
- **Date:** 2026-12-11
- **Issue:** #226 (GH-213b; parent #213, extends ADR-014)
- **Related:** #225 (GH-213a), #227 (GH-213c), #240 (background-tier upload size cap), ADR-041 (nonce-based CSP)

## Context

`POST /api/v1/admin/products/import` previously accepted only `multipart/form-data`
through a Next.js route handler, capping the parsed file at `10_000_000` bytes
(`MAX_IMPORT_REQUEST_BYTES = 11_000_000`). In production on Vercel, serverless
function request bodies above ~4.5 MB are rejected by the platform before the
route executes, making the documented 10 MB catalog import cap unreachable from
the browser wizard.

At the same time, `src/modules/storage/service.ts` (ADR-014) only supported
server-side `uploadFile` and presigned `GET` downloads (`getSignedDownloadUrl`).

## Decision

1. **Direct-to-storage presigned POST policy:** Add `POST /api/v1/admin/products/import/upload`
   (`catalog:manage`) to issue a short-lived S3/MinIO **presigned POST policy**
   for an actor-namespaced key (`imports/<actorUserId>/<uuid>/<sanitized-filename>`).
   - Policy conditions enforce `["content-length-range", 1, MAX_IMPORT_BYTES]`
     and `["eq", "$Content-Type", canonicalContentType]`.
   - Default TTL is 10 minutes (`600` seconds).
   - Empty or generic browser `File.type` values (`""`, `"application/octet-stream"`)
     and common CSV/TSV browser types are canonicalized server-side from the
     validated filename extension before signing.
2. **New dependency (`@aws-sdk/s3-presigned-post`):** Install `@aws-sdk/s3-presigned-post@^3.1182.0`
   (resolved in the same `@aws-sdk/*` 3.1189.x family as `@aws-sdk/client-s3`)
   rather than hand-rolling SigV4 POST policy signatures or weakening size
   enforcement with presigned PUT.
3. **Server-side verification & replay safety:**
   - `POST /api/v1/admin/products/import` dispatches on normalized `Content-Type`
     (`multipart/form-data` or `application/json`, `415` otherwise).
   - On JSON `mode=commit`, the route validates key ownership, `confirm === true`,
     the signed `previewToken`, and checks `admin_audit_log` replay **before**
     accessing object storage so lost-response retries succeed after object cleanup.
   - Otherwise, the server checks actor prefix ownership, runs `HeadObject`
     (`getObjectInfo`, distinguishing 404 from `503 storage_unavailable`), performs
     a bounded stream download (`downloadFileBounded`, max 10 MB), and decodes
     UTF-8 strictly before calling the shared preview/commit service.
   - Successful non-replayed commits delete the temporary object best-effort;
     failed previews/commits keep it for retry while an `imports/` lifecycle
     rule (`Days: 1`, `NoncurrentVersionExpiration: 1`, effective ~24–48 hours due
     to S3 midnight UTC rounding and asynchronous execution) expires abandoned
     objects.
4. **Private bucket, CORS, and CSP:**
   - The storage bucket stays private (no public read or list) and should be
     unversioned or configured with `NoncurrentVersionExpiration` so expired/deleted
     imports do not persist as noncurrent versions.
   - Browser direct uploads require CORS `POST` allowance (`MINIO_API_CORS_ALLOW_ORIGIN`
     for local MinIO; bucket CORS `AllowedMethods: ["POST"]` for **AWS S3**).
     Note: **Cloudflare R2** does not support browser HTML-form `POST` uploads
     (`createPresignedPost`); R2 deployments remain limited to the `<= 4 MB`
     multipart path until presigned `PUT` support is implemented (`#244`).
   - An explicit CSP `connect-src` allowance is derived for the storage upload
     origin (both path-style and virtual-hosted `S3_FORCE_PATH_STYLE=false`).
5. **Small-file fallback:**
   - The `multipart/form-data` path remains supported for direct API clients and
     for automatic browser fallback on files `<= 4_000_000` bytes when storage is
     unavailable; files above `4_000_000` bytes never fall back to multipart.

## Alternatives considered

- **Presigned `PutObjectCommand` (`@aws-sdk/s3-request-presigner`):** Requires
  no new package, but cannot reliably enforce a `content-length-range` at storage
  time against a browser-supplied `Content-Length`. Retained as the documented
  fallback (requiring a PUT client + CORS `PUT` + mandatory `HeadObject`) only
  if `@aws-sdk/s3-presigned-post` is unavailable.
- **Chunked upload through Next.js:** Adds multi-request reassembly complexity
  and still consumes serverless bandwidth and storage/state for chunks.

## Consequences

- Deployment and local Docker Compose must provision bucket CORS, a 24-hour
  lifecycle expiration rule on `imports/`, and CSP upload origin configuration
  before enabling browser uploads.
- Larger background-tier caps (`purpose: "background"`) are deferred to #227
  and #240 so upload-intent limits match the synchronous 10 MB `/import` limit.
