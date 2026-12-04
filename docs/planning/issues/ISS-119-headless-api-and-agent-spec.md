# ISS-119: Headless HTTP API (/api/v1/*) & Self-Describing Agent Spec (/spec)

- **Status**: Done (2026-12-04 — PR #44, CI run [47272032372](https://github.com/jtanori/com/actions/runs/47272032372), all six gates ✓)
- **Epic**: `EPIC-011`
- **Priority**: P1 (High)
- **Labels**: `api`, `headless`, `openapi`, `agent-workflow`, `security`
- **Depends on**: ISS-113, ISS-115, ISS-117 Phase 1, ISS-105 (so `/api/v1/*` and `/spec` expose the complete product, option, payment-intent, and admin contracts in one pass)

## Problem
Currently, external frontends cannot easily consume Commerce Starter as a standalone backend (e.g., at `api.mydomain.com`) because most mutations and reads are bound to internal Next.js Server Actions (`src/app/actions/*`) and same-origin cookies.
Users and AI coding agents should be free to deploy Commerce Starter at `api.mydomain.com`, point an agent at `https://api.mydomain.com/spec`, and build:
- only the public storefront + customer pages (while using the built-in admin at `api.mydomain.com/en/admin`), OR
- a full custom public, customer, and admin interface in any framework or domain.

## Architectural & Security Requirements
1. **Zero Business Logic Duplication**:
   - `/api/v1/*` route handlers must be thin transport wrappers (Zod validation -> call existing `src/modules/*/service.ts` -> JSON response).
2. **Dual Session & Cart Resolution (Cross-Origin Safe)**:
   - Auth resolution must accept **both** `Authorization: Bearer <sessionId>` (validated against the DB `sessions` table with expiry) and the existing session cookie (supporting optional `COOKIE_DOMAIN`, e.g., `.mydomain.com`).
   - Cart resolution must accept **both** `X-Cart-Id` header and the cart cookie, returning `cartId` in cart responses so cross-origin SPAs/SSR apps need not rely on third-party cookies.
3. **Strict CORS Allowlist (`CORS_ALLOWED_ORIGINS`)**:
   - Comma-separated origin allowlist in env (`CORS_ALLOWED_ORIGINS=https://mydomain.com,https://www.mydomain.com`).
   - Never emit `*` with credentials. Emit `Vary: Origin` and handle `OPTIONS` preflight on all `/api/v1/*` and `/spec` routes.
4. **Optional Storefront UI Toggle (`HEADLESS_STOREFRONT_ONLY`)**:
   - Allow operators to keep `/[locale]/admin/*`, `/api/*`, and `/spec` enabled on `api.mydomain.com` while disabling or redirecting the built-in public storefront pages if desired.
5. **RBAC & Collaborator Revenue Opacity**:
   - All `/api/v1/admin/*` endpoints enforce server-side `getCurrentUser()` + `assertCan()`. Collaborator responses strictly omit monetary fields (`totalInCents`, `subtotalInCents`, revenue metrics).

## Scope

### A. Versioned JSON API (`/api/v1/*`)
1. **Public Surface**:
   - `GET /api/v1/catalog/products` (search, category, productType, attributes filters)
   - `GET /api/v1/catalog/products/[slug]` (variants, inventory availability, compareAtPrice, attributes, purchase options, booking config)
   - `GET /api/v1/booking/slots` (`variantId`, `start`, `end`)
   - `GET / POST / PATCH / DELETE /api/v1/cart` (items + `selectedOptions`)
   - `POST /api/v1/booking/reserve` (creates 15-min pending slot hold)
   - `POST /api/v1/checkout` (creates order + outbound payment intent/session or test flow)
   - `POST /api/v1/newsletter` & `POST /api/v1/contact`
2. **Auth & Customer Surface**:
   - `POST /api/v1/auth/register`
   - `POST /api/v1/auth/login` (supports password + TOTP MFA `totpCode`; returns `{ token, expiresAt, user }` and sets cookie)
   - `POST /api/v1/auth/logout`
   - `GET /api/v1/auth/me`
   - `GET /api/v1/account/orders` & `GET /api/v1/account/orders/[orderNumber]`
   - `GET /api/v1/account/bookings`, `POST .../cancel`, `POST .../reschedule`
   - `GET /api/v1/account/deliverables/[id]/download`
3. **Admin & Collaborator Surface (`/api/v1/admin/*`)**:
   - Orders list/detail/fulfill/cancel, Products CRUD + prompts generation, Inventory adjust, Sessions list/status/reassign.

### B. Self-Describing Spec Endpoints (`/spec` and `/spec/agent`)
1. **`GET /spec` (OpenAPI 3.1 JSON)**:
   - Valid OpenAPI 3.1.0 document describing all `/api/v1/*` paths, parameters, request/response schemas, Bearer/Cookie security schemes, and error shapes.
   - Publicly readable (or toggleable via `SPEC_PUBLIC_ENABLED=true`) with CORS enabled so external agent tools can fetch it directly.
2. **`GET /spec/agent` (Markdown Agent Builder Pack)**:
   - Self-contained Markdown instructions + prompt recipes teaching an AI coding agent how to build:
     - **Option 1**: Public Storefront + Customer Portal only (pointing staff to `https://api.mydomain.com/en/admin`).
     - **Option 2**: Full Public + Customer + Admin UI.
   - Documents exact auth headers (`Authorization: Bearer`, `X-Cart-Id`), MFA login flow, booking slot hold -> checkout sequence, and TypeScript types.

## Current-state audit & dependency status (2026-12-03, main @ 495a061)

- Existing API surface: `src/app/api/{health,ready,jobs/process,webhooks/stripe,webhooks/conekta}`
  only — no `/api/v1/*`, no `/spec`. The route-handler pattern (Zod → service → JSON) is
  established by the webhook routes; `/api/v1/*` follows it.
- ISS-113: **Done** (#14, PR #36) — product payloads must carry `attributes`,
  `compareAtPriceInCents` (display-only), logistics columns.
- ISS-115: **Done** (#17 issue open pending closure; PR #38 merged, run 47095357863) —
  cart API accepts `selectedOptions` per line; checkout responses expose
  `options_snapshot` on order items; the OpenAPI schemas must model both.
- ISS-105: **Done** (spec + PR #34; #6 closure pending) — `/api/v1/checkout` reuses
  `orderService.checkout` + the payment-session path, so headless checkout inherits the
  provider-redirect contract (`redirectUrl`, `not_configured`, failure codes) — document it
  in `/spec/agent`, don't reinvent it.
- ISS-117 Phase 1: **open** — admin API surfaces (`/api/v1/admin/*`) are service-level and do
  **not** block on the admin UI; ship them against the existing services + RBAC. The admin
  *UI* stays separate (ISS-117).
- Auth: `sessions` table + `getCurrentUser()` cookie flow exists; Bearer resolution is the new
  piece (validate against `sessions` with expiry — no new auth system).

## Acceptance Criteria (stable IDs)
- [x] **API-AC-01**: `GET /spec` returns a valid OpenAPI 3.1.0 JSON document covering all
      `/api/v1/*` endpoints (structural unit test parses + asserts path/schema coverage;
      no external validator dependency). — `src/modules/api/openapi.ts`;
      `tests/unit/openapi-spec.test.ts` walks every route file and asserts a matching path.
- [x] **API-AC-02**: `GET /spec/agent` returns Markdown with the dynamic base URL and
      end-to-end recipes for Public-only, Public+Customer, and Admin builds — including the
      Bearer/`X-Cart-Id` contract, MFA login flow, and booking hold → checkout sequence. —
      `src/modules/api/agent-spec.ts`; `tests/unit/openapi-spec.test.ts`.
- [x] **API-AC-03**: External clients complete browse → cart → reserve slot → checkout →
      view order using only `Authorization: Bearer <token>` and `X-Cart-Id` (zero cookie
      dependency) — proven by an integration journey test. —
      `tests/integration/headless-api.test.ts` (no Cookie header is sent).
- [x] **API-AC-04**: CORS middleware rejects non-allowlisted origins; reflects allowlisted
      origins with `Vary: Origin`; never `*` with credentials; `OPTIONS` preflight handled on
      all `/api/v1/*` and `/spec` routes. — `src/middleware.ts` + `src/config/headless.ts`;
      `tests/unit/headless-cors.test.ts`.
- [x] **API-AC-05**: Collaborator Bearer token calling `/api/v1/admin/*` receives zero
      monetary fields (query/projection-level absence, integration-proven); non-admin roles
      get 403/404 per the existing capability model. — `src/modules/api/projections.ts`,
      `src/modules/api/admin-orders.ts`; integration test recursively asserts no money keys
      and a 403 on `/admin/products`.
- [x] **API-AC-06**: Cart/checkout contracts carry ISS-115 `selectedOptions` /
      `options_snapshot` in schemas + responses. — OpenAPI `SelectedOptions`/`OrderItem`;
      `toCartResponse`/`toOrderDetail` project `selectedOptions`/`optionsSnapshot`.
- [x] **API-AC-07**: ADR-031 (`docs/adr/ADR-031-headless-api-and-spec-contract.md`) recorded
      and indexed; `HEADLESS_STOREFRONT_ONLY` toggle implemented + documented. — ADR-031 +
      `docs/adr/README.md`; `src/config/headless.ts`; `src/middleware.ts`; `HEADLESS-API.md`.

## Implementation record — 2026-12-04

Branch: `feat/iss-119-headless-api` (off `main` `aba60e4`; PR pending).

Shipped surface:

- Public: catalog list/detail, booking slots/reserve, cart CRUD, checkout, contact, newsletter.
- Auth/customer: register, login (password + TOTP), logout, me; account orders/bookings/
  deliverables with ownership guards.
- Admin: orders list/detail/fulfill/cancel, products list/create/detail/update/archive,
  inventory adjust, booking sessions list/detail/status/reassign.
- Spec: `GET /spec` (OpenAPI 3.1 JSON) and `GET /spec/agent` (Markdown builder pack).
- Transport: Bearer-first auth, `X-Cart-Id` carts, CORS allowlist, `HEADLESS_STOREFRONT_ONLY`
  404 guard, `SPEC_PUBLIC_ENABLED` visibility toggle.
- Shared services: `src/modules/checkout/service.ts` (API checkout orchestration),
  `src/modules/contact/service.ts`, and `src/modules/marketing/newsletter-service.ts`.

Local evidence (2026-12-04):

~~~bash
npx tsc --noEmit                         # exit 0
npm run lint                             # 0 issues
npm run test:unit                        # 26 files / 132 tests passed
npx vitest run tests/integration/headless-api.test.ts   # 6/6 passed
~~~

Deferred (coordination with Stream A, recorded in `x-deferred-endpoints` and
`docs/guides/HEADLESS-API.md`):

- `POST /api/v1/admin/products/{id}/prompts` — needs the ISS-116 `marketing-prompts.ts` module.

ISS-114 merged during this work, so the newsletter endpoint is shipped and the storefront
`commerce.ts` / `contact.ts` / `newsletter.ts` actions now delegate to the shared services
(the parallel-window duplication is removed).

## Verification
~~~bash
npm run typecheck && npm run lint
npx vitest run tests/unit/openapi-spec.test.ts tests/integration/headless-api.test.ts
bash scripts/verify.sh
~~~

## Doc-Touch (ADR-030)
New `docs/adr/ADR-031-headless-api-and-spec-contract.md`,
`docs/guides/HEADLESS-API.md`, update `docs/architecture/ARCHITECTURE.md`,
`docs/architecture/INTEGRATIONS.md`, `docs/security/SECURITY.md` (CORS + Bearer token),
`docs/operations/OPERATIONS.md`, and `README.md`.

## Required evidence (per EVIDENCE-STANDARD)

- CI run URL with all six gates ✓ (Gate 4 carries `tests/integration/headless-api.test.ts`,
  Gate 3 the OpenAPI structural unit test).
- Captured `GET /spec` response head (valid JSON, `openapi: 3.1.0`) + a executed journey-test
  transcript in the PR evidence comment.
- CORS negative/positive capture (rejected origin vs reflected origin + `Vary: Origin`).

## Completion checklist

- [x] ADR-031 recorded + indexed (same commit as the first `/api/v1/*` route).
- [x] Public surface + auth/customer surface merged (API-AC-01..04, 06).
- [x] Admin/collaborator surface merged with revenue-opacity proof (API-AC-05).
- [x] `/spec/agent` recipes validated against the shipped contracts (API-AC-02).
- [x] `HEADLESS_STOREFRONT_ONLY` toggle + docs (API-AC-07).
- [x] Spec flipped to Done with CI run URL; GitHub #21 synced + closed. — PR #44, run
      [47272032372](https://github.com/jtanori/com/actions/runs/47272032372); the admin prompts
      endpoint remains deferred to ISS-116 (documented above). GitHub #21 is left open for the
      maintainer lifecycle flip.

## Final evidence — 2026-12-04

- **PR**: [#44](https://github.com/jtanori/com/pull/44) (`feat/iss-119-headless-api`)
- **Head**: `3f1638f` (rebased onto `main` `2539dda`, after ISS-114)
- **CI**: [run 47272032372](https://github.com/jtanori/com/actions/runs/47272032372) — all six
  gates ✓ (TypeScript, ESLint, unit + i18n parity, live integration, production build,
  Playwright). Gate 6 covers the storefront/storefront-action refactor; Gate 4 covers
  `tests/integration/headless-api.test.ts` (journey, CORS contract, revenue opacity, ownership
  guards, newsletter).
- **Local**: `tsc --noEmit` exit 0; `npm run lint` 0 issues; `npm run test:unit` 27 files /
  150 tests; targeted integration 4 files / 15 tests. Playwright was deferred to CI per the
  author's host limitation and passed there.
- **Deferred**: `POST /api/v1/admin/products/{id}/prompts` (ISS-116), recorded in the OpenAPI
  `x-deferred-endpoints` and the agent pack.
