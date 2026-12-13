# GH-279 — Narrow and verify production bucket CORS

- **Issue:** [#279](https://github.com/jtanori/com/issues/279)
- **Status:** Planned — implementation in progress
- **Scope:** `scripts/deploy/`, `tests/unit/`, `.github/workflows/release.yml`, `docs/operations/`.
- **Non-goals:** changing `CORS_ALLOWED_ORIGINS` (app API CORS), changing the presigned upload flow, or introducing new storage providers.

## Incident / gap

The production bucket (`S3_BUCKET_NAME`; local production config uses `files-private`) allows
browser CORS from `*` with `GET`, `PUT`, `POST`, `HEAD`, and `DELETE`. The presigned
catalog upload only needs a browser `POST` from the app origin. The broad rule is a
hardening gap and is not enforced by the release workflow.

`CORS_ALLOWED_ORIGINS` in Vercel/middleware is the app’s `/api/v1` and `/spec` CORS
allowlist; it is a different surface and is not the fix.

## Design

- Add `scripts/deploy/bucket-cors.ts`:
  - derive origins from `APP_URL` / `NEXT_PUBLIC_APP_URL` using the existing public
    HTTPS host validation (no hard-coded production domain);
  - build `CORSRules` with `AllowedOrigins` = configured origins,
    `AllowedMethods: ["POST"]`, `AllowedHeaders: ["*"]`,
    `ExposeHeaders: ["ETag"]`, `MaxAgeSeconds: 3000`;
  - `--check` reads `GetBucketCors` and fails on `*`, non-POST methods, extra
    origins, missing ETag, or a missing policy;
  - `--apply` writes `PutBucketCors` and then runs the same check;
  - `--dry-run` prints the policy; `--env-file` loads local values without printing
    secrets.
- Add pure tests for the builder and evaluator.
- Add a release preflight step `npm run deploy:bucket-cors:check` before
  backup/migration/deploy.
- Update `DEPLOYMENT.md` so the script is authoritative;
  `docker/minio/cors.json` remains an illustrative reference, not the production
  source of truth.
- Apply the narrowed policy to production and verify.

## Acceptance criteria

- **AC-01** Builder emits exactly the configured HTTPS origins, `POST`, `*` headers,
  `ETag`, and no other methods.
- **AC-02** `--check` passes only when the live policy has no `*`, only `POST`,
  includes `ETag`, and has no origins outside the configured set.
- **AC-03** The release workflow fails before deploying if the bucket CORS check
  fails.
- **AC-04** Production bucket CORS is narrowed and `--check` passes.
- **AC-05** Docs state where the policy lives and distinguish it from
  `CORS_ALLOWED_ORIGINS`.

## Verification

```bash
npx vitest run tests/unit/bucket-cors.test.ts
npm run deploy:bucket-cors:check
npm run typecheck
npm run lint
npx vitest run tests/unit
npm run build
```

Full CI is the final gate.

## Result

The production policy was applied to the configured bucket (`files-private` in the
local production config) on 2026-12-12 and verified:

```text
[bucket-cors] passed: https://www.bretu.dev; POST; ETag exposed
```

The previous rule allowed `*` with `GET`, `PUT`, `POST`, `HEAD`, and `DELETE`.
