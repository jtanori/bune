# ISS-119: Headless HTTP API (/api/v1/*) & Self-Describing Agent Spec (/spec)

- **Status**: Open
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

## Acceptance Criteria
- [ ] `GET /spec` returns a valid OpenAPI 3.1.0 JSON document covering all `/api/v1/*` endpoints.
- [ ] `GET /spec/agent` returns Markdown instructions with dynamic base URL and end-to-end recipes for Public-only, Public+Customer, and Admin builds.
- [ ] External clients can complete the full journey using only `Authorization: Bearer <token>` and `X-Cart-Id` headers (zero cookie dependency): browse -> cart -> reserve booking slot -> checkout -> view order/session.
- [ ] CORS middleware rejects non-allowlisted origins and reflects allowlisted origins with `Vary: Origin`.
- [ ] Collaborator Bearer token calling `/api/v1/admin/*` receives zero monetary fields.
- [ ] ADR-031 (`docs/adr/ADR-031-headless-api-and-spec-contract.md`) recorded and indexed.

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
