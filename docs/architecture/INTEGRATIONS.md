# Integrations Registry & State Machine

## Integration States

Every external integration must report one of three explicit states:

1. `ok`: Configured, authenticated, and operational.
2. `not_configured`: Required environment variables are empty or missing.
3. `fail`: Configured credentials failed authentication or network error.

---

## Service Registry

| Provider               | Purpose                                  | Local Adapter               | Production Target      | Environment Variables                                                                                                                                                                                                                                                                                                                     |
| ---------------------- | ---------------------------------------- | --------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **PostgreSQL**         | Primary Database                         | Docker (`localhost:5433`)   | Neon PostgreSQL        | `DATABASE_URL` (pooled runtime), `DATABASE_URL_UNPOOLED` (direct migrations/admin)                                                                                                                                                                                                                                                        |
| **Mailpit / Resend**   | Transactional email, newsletter, contact | Docker Mailpit (HTTP)       | Resend (HTTPS)         | `EMAIL_PROVIDER` selects (`resend` \| `mailpit`; `smtp` is a legacy alias for Mailpit). `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `MAILPIT_URL`, `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION`, `CONTACT_EMAIL`, `UNSUBSCRIBE_SECRET`. `SMTP_*` are inert (ISS-211, ISS-127, ADR-036). See [email providers](../guides/EMAIL-PROVIDERS.md). |
| **MinIO / S3**         | Object Storage                           | Docker (`localhost:9002`)   | AWS S3 / Cloudflare R2 | `S3_ENDPOINT`, `S3_BUCKET_NAME`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`                                                                                                                                                                                                                                                               |
| **Stripe**             | Payment Processor                        | Mock / Sandbox              | Stripe Production      | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`                                                                                                                                                                                                                                                                                              |
| **Conekta**            | Payment Processor                        | Mock / Sandbox              | Conekta Production     | `CONEKTA_PRIVATE_KEY`, `CONEKTA_WEBHOOK_SECRET` (legacy fallback: `CONEKTA_SECRET_KEY`)                                                                                                                                                                                                                                                   |
| **OpenAI / Anthropic** | AI Deliverables                          | Deterministic Test Provider | Real LLM Provider      | `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`                                                                                                                                                                                                                                                                                                |

**Neon endpoints (ISS-123):** the runtime uses the pooled `-pooler` URL. Migrations,
Drizzle Kit, and admin scripts resolve `DATABASE_URL_UNPOOLED` (fallbacks
`DIRECT_DATABASE_URL`, `POSTGRES_URL_NON_POOLING`, then `DATABASE_URL`). A pooled URL used
for migrations is a configuration error; the migration-safety audit warns. See
`docs/guides/DATABASE-MIGRATIONS.md`.

**Deployment path (ISS-128):** production deploys only from a `v*` release or manual
dispatch. The release workflow asserts CI for the exact SHA, creates a Neon branch (or
verified encrypted dump), applies expand migrations through the direct URL, creates a
Vercel deployment for that SHA through the API, polls to `READY`, smokes the production
URL, and records evidence. Contract migrations use a separate manual workflow. Runtime
variables live in Vercel; deploy/migration credentials live in the protected GitHub
`production` environment.

---

## Outbound Payment Endpoints

Payment adapters create payment sessions server-side with native `fetch`; no provider SDKs are
installed. Their currency comes from the order, not the theme, locale or featured-products
preference. See [cart currency preflight](../domains/payments.md#cart-currency-preflight) before
any catalog rollout. A successful unconfigured checkout does not prove provider currency parity.

| Provider    | Endpoint                                           | Request encoding                    | Auth / required headers                                                              | Idempotency       | Required env var      |
| ----------- | -------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------ | ----------------- | --------------------- |
| **Stripe**  | `POST https://api.stripe.com/v1/checkout/sessions` | `application/x-www-form-urlencoded` | `Authorization: Bearer <secret>`                                                     | `Idempotency-Key` | `STRIPE_SECRET_KEY`   |
| **Conekta** | `POST https://api.conekta.io/orders`               | `application/json`                  | `Authorization: Bearer <private key>`, `Accept: application/vnd.conekta-v2.1.0+json` | `Idempotency-Key` | `CONEKTA_PRIVATE_KEY` |

Both adapters use a 30-second timeout and require a non-empty idempotency key. A missing key in
`.env.local` returns `{ status: "not_configured" }` without making a request. A configured provider
fails closed with a structured `PaymentProviderError`; it never falls back to the test provider.

Stripe uses hosted Checkout Sessions with `success_url` / `cancel_url` built from `APP_URL` (with
`NEXT_PUBLIC_APP_URL` accepted as a fallback), locale, and the order number. Conekta uses its hosted
checkout URL. Checkout still creates and reserves the order when the selected provider is
unconfigured, but skips the outbound call and returns `not_configured` so local development, CI, and
Playwright keep the deterministic flow; no fake provider keys are exported in CI.

Provider idempotency is scoped per order (`checkout_<orderId>`). A definitive failure cancels the
order and releases stock, and the next submit creates a fresh order attempt and a fresh provider
session; ambiguous failures reuse the same order and session.

Checkout and webhooks share an **update-or-insert by `payments.external_id`** path. The created
session is stored with `payments.payload` as the only home for `clientSecret` / `redirectUrl`; no
schema columns are added.

**Implemented:** order → provider session → `payments.payload` → redirect/cancel URL, with
non-retryable failures cancelling/releasing stock and ambiguous failures keeping the reservation.
The checkout page consumes `redirectUrl` (ISS-105 client half; PR #34).

## Headless API Transport (ADR-031)

`/api/v1/*` and `/spec*` are first-party HTTP surfaces, not external integrations. They reuse the
existing domain services (no second commerce implementation) and add:

| Concern         | Contract                                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Auth            | `Authorization: Bearer <sessions.token>` first, existing cookie as fallback.                                                          |
| Cart            | `X-Cart-Id` header (cookie-free); every cart/checkout response returns the id.                                                        |
| CORS            | `CORS_ALLOWED_ORIGINS` allowlist; reflected origin + `Vary: Origin` + credentials; no wildcard-with-credentials; `OPTIONS` preflight. |
| Spec            | `GET /spec` (OpenAPI 3.1 JSON) and `GET /spec/agent` (Markdown recipes). `SPEC_PUBLIC_ENABLED=false` requires an admin Bearer token.  |
| API-only mode   | `HEADLESS_STOREFRONT_ONLY=true` 404s public storefront pages, keeps admin/login/API/spec.                                             |
| Revenue opacity | Collaborator `/api/v1/admin/*` responses omit all monetary fields; provider payloads are never exposed.                               |

All scoped endpoints are shipped: newsletter signup uses the ISS-114 backend, and the admin
product prompt drafts use the ISS-116 deterministic builder. See `docs/guides/HEADLESS-API.md`.

## Production release audit (ISS-118)

`scripts/release-audit.sh` validates the production env contract for every integration above:
database/URL/https, Stripe/Conekta webhook secrets when enabled, cron secret, S3 credentials
(no dev defaults), an email transport that can actually deliver (ISS-211), and optional
LLM/analytics warnings. It also checks log hygiene,
committed credentials, the `OPENAI_*` boundary, migration journal/applied state, destructive-op
annotations, and an empty `VERIFICATION-DEBT.md`. `.github/workflows/release.yml` is the sole
`environment: production` path and uploads `reports/release-audit.md`.

## Legal readiness and checkout (ISS-126)

Compliance is an internal DB-backed domain, **not** an external legal service or
certification. Owner dashboard and `check-legal-compliance.ts` use the same pure
both-locale evaluator. The CLI uses an explicit direct URL, fails unknown mode
closed, and is required by release audit/preflight plus the post-migration gate.
No new provider, secret, SDK or legal-mode environment variable is introduced.

Web/API checkout requires terms/privacy acceptance and resolves current versions
on the server for new orders before order/provider work (API missing acceptance
422; live-unready or unavailable state 503). Existing settled/pending replays
retain the original acceptance and do not consult today's legal readiness;
literal acceptance and input validation still apply. Cancelled retries creating
new orders must pass current readiness. Orders store immutable acceptance snapshots; demo IDs
are explicitly prefixed. This is an intentional pre-launch API contract change;
OpenAPI and the agent builder pack document it. Contact/newsletter integrations
and marketing consent remain ISS-127.

Payment webhook routes distinguish typed validation errors from unexpected processing failures; the latter return a generic 500 without internal details.

## Direct-to-storage presigned catalog import uploads (ADR-045)

`POST /api/v1/admin/products/import/upload` (`catalog:manage`) issues a 10-minute
presigned S3/MinIO POST policy (`@aws-sdk/s3-presigned-post`) scoped to
`imports/<actorUserId>/<uuid>/<sanitized-filename>`, enforcing `1..10_000_000`
bytes (`content-length-range`) and a server-canonicalized `Content-Type` on the
private bucket (`S3_BUCKET_NAME`, never public read/list).

The browser uploads directly to S3/MinIO (requiring bucket `POST` CORS and a
matching `connect-src` CSP origin via `S3_ENDPOINT` + `S3_FORCE_PATH_STYLE`),
then passes `{ objectKey }` to `POST /api/v1/admin/products/import`. The server
validates key ownership, checks `HeadObject` (`getObjectInfo`) and a bounded
stream download (`downloadFileBounded`, max 10 MB), deletes the temporary object
best-effort after a successful commit, and relies on an `imports/` lifecycle
expiration rule (`Days: 1`, `NoncurrentVersionExpiration: 1`) to clean up
abandoned uploads. S3 rounds expiration to the next midnight UTC and applies it
asynchronously, so an abandoned upload can remain for roughly 24 to 48 hours.
The `multipart/form-data`
path remains active for direct API clients and for automatic fallback on files
`<= 4_000_000` bytes when storage is unavailable. Browser presigned `POST`
uploads require AWS S3 or MinIO (Cloudflare R2 `PUT` support is tracked in
`#244`).
