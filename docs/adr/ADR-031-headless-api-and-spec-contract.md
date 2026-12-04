# ADR-031: Headless HTTP API and Self-Describing Spec Contract

- **Status**: Accepted
- **Date**: 2026-12-04
- **Issue**: ISS-119 (#21)
- **Epic**: EPIC-011
- **Supersedes**: none

## Context

External storefronts, mobile apps, and AI coding agents need to consume Commerce Starter as a
standalone backend (`api.mydomain.com`) without depending on Next.js Server Actions or
same-origin cookies. The existing domain services (`src/modules/*`) are already
transport-neutral, but the only HTTP surface is health/ready, the cron worker, and payment
webhooks.

Two constraints shape the solution:

1. **Zero business-logic duplication.** `/api/v1/*` must be a thin transport layer over the
   existing services, not a second commerce implementation.
2. **Parallel-safe ownership.** ISS-119 runs alongside Stream A (ISS-114/116/117), which owns
   `src/app/actions/{commerce,contact}.ts`, `messages/*`, `schema.ts`, `drizzle/*`, and the
   admin UI. The API must not edit those files.

## Decision

### 1. Versioned JSON transport

- All routes live under `src/app/api/v1/**` and follow Zod → domain service → JSON.
- Success bodies are `{ data }` (lists add `{ meta }`); errors are
  `{ error: { code, message, details? } }` with stable HTTP statuses.
- Shared helpers live in `src/app/api/v1/_lib/{http,auth,cart}.ts`.
- Serializers/projections live in `src/modules/api/*`, keeping route files thin and making the
  revenue-opacity projection unit-testable.

### 2. Dual auth, cookie-optional clients

- `Authorization: Bearer <sessionToken>` is validated against the existing `sessions` table via
  `getUserForSessionToken()` (expiry + `users.is_active`), then the existing cookie is accepted
  as a fallback.
- The API reads cookies from the `NextRequest` object, not `next/headers`, so handlers are
  directly testable and external clients need no cookies.
- Login/register return `{ token, expiresAt, user }` and set the storefront cookie; `COOKIE_DOMAIN`
  is honored for multi-subdomain deployments. No new auth system or table is introduced.
- `/auth/login` supports password + TOTP (`totpCode`) with the existing `verifyTOTPCode()`.

### 3. Cart resolution via `X-Cart-Id`

- Resolution order: authenticated user cart → `X-Cart-Id` header → guest cookie → new anonymous
  cart.
- Every cart/checkout response returns the cart id in the body **and** the `X-Cart-Id` response
  header. Guest cart ids are unguessable UUIDs; possession is the same trust model as the
  existing cookie.
- No third-party-cookie dependency for cross-origin SPAs/SSR apps.

### 4. Checkout contract

- `POST /api/v1/checkout` calls a new shared `createCheckoutSession()` service. It preserves the
  ISS-105 invariants: deterministic `not_configured` flow with no outbound provider call,
  cancelled-order retry with a fresh order key, definitive failures cancel/release stock,
  ambiguous failures keep `pending_payment`, and the cart clears only after an outcome.
- Provider payloads (`clientSecret`, `redirectUrl` internals) are never returned; only the
  contract fields (`redirectUrl`, `paymentStatus`, `provider`) are exposed.

### 5. CORS and headless deployment

- `CORS_ALLOWED_ORIGINS` is a comma-separated allowlist. Allowlisted origins are reflected with
  `Vary: Origin` and credentials; wildcard-with-credentials is never emitted. With an allowlist
  configured, non-allowlisted browser origins receive `403`. Requests without an `Origin`
  header (server-to-server) pass through. `OPTIONS` preflight is handled in middleware.
- `HEADLESS_STOREFRONT_ONLY=true` returns `404` for public storefront pages while keeping
  `/{locale}/admin`, `/{locale}/login`, `/api/*`, and `/spec*` available.
- Env-dependent headless logic lives in the server-only `src/config/headless.ts`, not
  `src/config/store.config.ts`. `store.config.ts` is imported by client components, where
  non-`NEXT_PUBLIC_*` env vars are not inlined; keeping the toggle out of that module avoids
  evaluating server config in the browser and avoids a cross-stream edit.

### 6. Self-describing spec

- `src/modules/api/openapi.ts` is a hand-written, dependency-free OpenAPI 3.1.0 document.
  `tests/unit/openapi-spec.test.ts` walks every `route.ts` under `src/app/api/v1` and asserts a
  matching path entry, so the contract cannot silently drift.
- `GET /spec` serves the document; `GET /spec/agent` serves a Markdown builder pack with the
  dynamic base URL, three recipes (public-only, public+customer, full admin), auth/cart/booking/
  checkout sequences, TypeScript types, and error codes.
- `SPEC_PUBLIC_ENABLED` defaults to public (`!== "false"`); production deployments can set
  `false` to require an admin Bearer token. `.env.example` and the ops runbook recommend
  disabling it in production.

### 7. RBAC and collaborator revenue opacity

- Every `/api/v1/admin/*` handler resolves the caller server-side and calls `requireCapability()`
  against the existing capability matrix.
- Collaborator order responses are built from the existing
  `collaboratorService.getAssignedOrdersForCollaborator()` projection (assigned orders only) and
  never include `subtotalInCents`, `taxInCents`, `shippingInCents`, `totalInCents`,
  line-item prices, payment amounts, or revenue aggregates. Product, inventory, and
  session-reassignment admin endpoints return `403` for collaborators.
- Account resources (orders, bookings, deliverables) verify ownership before returning data;
  non-owned resources return `404` so identifiers cannot be probed.
- `payments.payload` is never exposed by any API response.

## Cross-stream integration (no deferrals)

- `POST /api/v1/newsletter` shipped once ISS-114 landed: the API route and the storefront
  action share `src/modules/marketing/newsletter-service.ts` (case-insensitive dedupe via the
  `lower(email)` unique index + `ON CONFLICT DO NOTHING`, honeypot handled at the transport).
- `POST /api/v1/admin/products/{id}/prompts` shipped once ISS-116 landed: it calls the pure
  `buildMarketingPrompts()` builder; no persistence and no LLM call.
- The storefront `commerce.ts`, `contact.ts`, and `newsletter.ts` actions delegate to the shared
  modules (`modules/checkout/service.ts`, `modules/contact/service.ts`,
  `modules/marketing/newsletter-service.ts`), and the admin product PATCH delegates to the
  ISS-117 `catalogService.updateProduct()`. The temporary duplication from the parallel window is
  gone.
- The OpenAPI `x-deferred-endpoints` list is empty.

## Consequences

- External clients can complete browse → cart → reserve → checkout → order with Bearer +
  `X-Cart-Id` only; proven by `tests/integration/headless-api.test.ts`. Newsletter signup is
  available without auth and shares the ISS-114 persistence path.
- The spec is discoverable by agents at `GET /spec` and `GET /spec/agent` without adding a
  dependency or a code-generation step.
- The built-in storefront keeps working unchanged; the headless mode is opt-in. Storefront
  checkout/contact/newsletter actions now delegate to the same services the API uses, so the
  orchestration exists in one place.
- No new tables, migrations, message-catalog edits, or admin-UI edits are required.

## Alternatives considered

- **Server Actions as the external API.** Rejected: same-origin cookie coupling, form encoding,
  and no versioned contract.
- **Zod → OpenAPI code generation.** Rejected for v1: adds a dependency and a build step for a
  small surface; the structural route-coverage test provides the same drift protection.
- **Wildcard CORS with credentials.** Rejected: invalid/unsafe; credentials require an explicit
  origin reflection.
- **Putting `HEADLESS_STOREFRONT_ONLY` in `store.config.ts`.** Rejected because that module is
  bundled into client components; env-dependent server behavior belongs in a server-only module.

## Evidence

- `tests/unit/openapi-spec.test.ts` — OpenAPI 3.1 structure, route coverage, deferred endpoints,
  agent pack content.
- `tests/unit/headless-cors.test.ts` — allowlist reflection, denial, preflight, no wildcard,
  headless 404 allowlist.
- `tests/integration/headless-api.test.ts` — zero-cookie journey, deterministic checkout,
  collaborator revenue opacity, admin visibility, ownership guards.
- CI run URL with all six gates is recorded in the ISS-119 spec after the PR run.
