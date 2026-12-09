# Security Posture

Scope: authentication, authorization, input validation, payments, background endpoints, secrets handling.
Evidence lives in the referenced modules and their tests; this document records controls and known risks.

## Authentication and sessions

- scrypt password hashing (`scrypt:salt:key`, 16-byte salt, 64-byte key), timing-safe comparison,
  legacy 2-part hash compatibility in `identity/auth-session.ts`.
- Session cookie `commerce_session_user`: `httpOnly`, `sameSite=lax`, 30-day expiry
  (`SESSION_TTL_MS`), `Secure` in production. The cookie contains a **signed** token
  (`v1.<sid>.<hmac>`, ISS-212) — no identity fields and no role. The `sessions` row holds
  only the `sid`, so a database dump alone does not yield a usable cookie, and rotating
  `BETTER_AUTH_SECRET` invalidates every issued session at once.
- `getCurrentUser()` resolves the token through `sessions` joined to `users`, rejects expired
  rows, and rejects `users.is_active = false`. The admin layout calls `getCurrentUser()`; there
  is no trusted cookie JSON.
- **Auth-authority invariant:** the actor's role is always resolved server-side from the
  authenticated session joined to `users`. It is never accepted from a request body, form field,
  cookie payload, header, JWT claim, `NEXT_PUBLIC_*` value, or client state. The only role-like
  value accepted from a form is the **target** role in user management, validated against the
  allowlist and the actor's capabilities.

## MFA

- TOTP (RFC 6238, 30s step, 6 digits) with +/-1 step drift tolerance and constant-time comparison.
- Enforced in `loginAction` when `users.mfa_enabled` is true.
- No replay cache: a code remains valid for its whole window (~90s with drift).
- No forced enrolment for privileged roles yet.

## Authorization (RBAC)

- Explicit capability matrix per role (`modules/auth/permissions.ts`); server actions call
  `assertCan` and route handlers call `requireCapability`.
- Roles: `customer`, `collaborator`, `admin`, `owner`. `owner` inherits every admin capability
  plus `legal:manage` and `owners:manage`; `admin` has neither owner capability.
- **Owner governance:** only an actor with `owners:manage` may assign/revoke `owner` or modify an
  owner row. Admins may manage customers, collaborators, and admins, but cannot promote to owner
  or touch an owner row. Owner changes lock the `app_settings('owner_governance')` row, re-check
  the active owner count, refuse to demote the last active owner, and write an append-only
  `admin_audit_log` row. The Vercel-safe claim route is active only while zero owners exist.
- Collaborators receive **operational-only** data scoped to assigned orders/bookings; no
  financial totals. Owner is staff for financial data; collaborator opacity is unchanged.
- Admin routes are guarded by `src/app/[locale]/admin/layout.tsx`, and every page/action re-checks
  its own capability.

## Input validation

- Zod schemas for checkout, product creation, cart input, and AI job payloads.
- Integer minor units for all money; no floating-point currency math.

## Content Security Policy (ISS-161)

- `src/middleware.ts` builds the CSP per request and returns it as
  `Content-Security-Policy`; the static policy was removed from `next.config.ts`.
- `script-src` is `'self'` plus a per-request nonce. `unsafe-inline` and
  `unsafe-eval` are absent in production; `unsafe-eval` and HMR WebSockets are
  added only when `NODE_ENV=development`.
- Inline JSON-LD scripts read `x-nonce` from `headers()` and carry the same
  nonce. Next.js stamps its own bootstrap/chunk scripts from the request CSP.
- Nonces require dynamic rendering. The localized 404 (`not-found.tsx`) reads
  request headers so a prerendered shell cannot ship nonce-less scripts.
- `img-src` is `'self' data: blob: https://images.unsplash.com` plus the
  configured `S3_ENDPOINT` origin; `connect-src` is `'self'` plus that origin;
  `frame-src` is `'self'` plus the configured `JITSI_BASE_URL` (default
  `https://meet.jit.si`). No wildcard `https:` source is allowed.
- `object-src 'none'`, `worker-src 'self' blob:`, `base-uri 'self'`,
  `frame-ancestors 'self'`, `form-action 'self'`, and
  `upgrade-insecure-requests` (production only).
- Violations post to `/api/csp-report`. The sink stream-caps the body at
  16 KiB, dedupes bursts, and logs only the directive, the **origin** of the
  document/blocked URL, and the source line — never paths, queries, script
  samples, or report bodies. Set `CSP_REPORT_URI` to forward to an external
  sink and `CSP_REPORT_ONLY=true` for a staging report-only rollout before
  enforcing.

## Payments

- Stripe and Conekta webhooks verified with HMAC-SHA256 over the raw body.
- Replay protection ledger `processed_webhook_events(unique provider,event_id)`.
- **Known risk:** webhook secret defaults exist for development; production must set
  `STRIPE_WEBHOOK_SECRET` / `CONEKYA_WEBHOOK_SECRET` (fail-closed guard is recommended when unset).
- Checkout currently creates `pending_payment` orders; outbound intents are pending ISS-105.

## Background endpoints

- `/api/jobs/process` requires `Authorization: Bearer $CRON_SECRET` and returns **503 in production**
  when the secret is unset (fail closed). It performs booking expiry/reminders and queue draining.

## Storage

- Presigned download URLs (default 1h TTL) via `@aws-sdk/s3-request-presigner`; the storage client never
  exposes credentials to the browser. Local MinIO credentials are development-only.
- Deliverable server-action and account-API signing use the same order-bound authorization check.
  Staff and the account order owner may download consistent records; an anonymous guest needs a
  valid signed proof for that guest order. Legacy null-user rows follow their order owner;
  inconsistent owner/order rows and budget-skipped rows are denied. A signed-in non-owner cannot
  override ownership using a guest proof. A previously issued presigned URL remains usable until
  expiry or provider-side revocation; private bucket configuration requires separate verification.

For a read-only role and TLS evidence procedure, see [Database role inventory](DATABASE-ROLE-INVENTORY.md). It does not assert production configuration.

## Secrets and logging

- Unexpected versioned API errors now return a fixed internal-error response;
  expected public errors use explicit contracts. Booking and deliverable
  download actions, webhook and worker routes, and image storage failures do not
  return unexpected exception messages. Job failures and contact notification
  failures store fixed descriptions rather than raw provider or database errors.
- The structured logger omits Error names, messages, stacks and causes; callers
  must still avoid placing sensitive free-form text or URLs in messages and
  fields. This is not a guarantee that other console/logging paths are safe.
- The release dump fallback keeps its database password out of command arguments
  using a temporary private pgpass file. See the operations guide for cleanup,
  runner isolation and remaining recovery verification requirements.

- `.env.local` is gitignored; `.env.example` documents required variables with empty values.
- LLM fallback warnings use fixed reason categories and do not log provider response bodies, endpoint URLs or API keys.
- Dependency audit baseline (12 findings: 7 moderate, 3 high, 2 critical) is recorded in
  `docs/planning/BASELINE.md`; remediation is tracked, not silently ignored.

## Release audit (ISS-118)

`scripts/release-audit.sh` enforces the production safety contract at release time (ADR-030
docs in `OPERATIONS.md`):

- **Env contract:** BLOCK on a missing/localhost `DATABASE_URL`, non-HTTPS/localhost public URL,
  missing or dev-default Stripe/Conekta webhook secrets when the provider is enabled, missing
  `CRON_SECRET`, dev-default S3 credentials, and localhost SMTP. Optional LLM/analytics gaps are
  warnings.
- **Log hygiene:** `check-security-smoke.ts` fails any `console.*` line referencing a
  secret/password/API-key/token variable outside tests. `OPENAI_*` env access is confined to
  `src/modules/ai-deliverables/llm-config.ts` (ISS-108 boundary).
- **Committed credentials:** tracked `.env`, `.env.local`, `.env.production`, `*.pem`, `*.key`,
  `id_rsa`, `id_ed25519`, and `credentials.json` fail the audit; `.env.example` is allowed.
- **Config hygiene:** `src/config/**` must not hardcode localhost service URLs.
- **Migration safety:** every `drizzle` journal entry must have its SQL + snapshot, no SQL file
  may be orphaned, and every journaled migration must be applied in the target database
  (read-only count query through the direct/unpooled URL). New migrations declare
  `-- migration-phase: expand|contract`. `DROP TABLE`, `TRUNCATE`, `DELETE FROM`, `DROP COLUMN`,
  `RENAME COLUMN`, `ALTER COLUMN ... TYPE`, `SET NOT NULL`, and `DROP CONSTRAINT` require the
  contract phase and an `-- allow-destructive: <reason>` annotation.
- **Verification debt:** `docs/planning/VERIFICATION-DEBT.md` must have no open rows before the
  final release gate.
- **Sole deploy path:** `.github/workflows/release.yml` is the only workflow allowed to
  deploy code and use `environment: production` for the release. The contract workflow may
  bind the same protected environment for secrets/approvals but never deploys. The release
  reads production secrets only in the preflight/migration/deploy/smoke steps and uploads
  evidence under `reports/releases/`.
- **Token scope and masking:** `VERCEL_TOKEN` is project-scoped; `NEON_API_KEY` and the
  database URL live in the protected environment. `vercel pull` is never run on
  `pull_request` events, and logs never print database URLs, tokens, cookies, or full env
  files. The backup artifact is encrypted and access-controlled.
- **Release guards:** exact-SHA CI assertion (including skipped/neutral checks), direct
  migration URL, drift/phase/contract gates, mandatory backup, applied-count check,
  post-deploy smoke, and conservative rollback. Contract migrations are manual and
  forward-only.

## Session tokens

The `commerce_session_user` cookie contains a signed token, never user identity fields:

```text
token = "v1." + sid + "." + base64url(HMAC-SHA256(BETTER_AUTH_SECRET, "session.v1." + sid))
sid   = 32 random bytes, hex — this, and only this, is stored in `sessions.token`
```

`modules/auth/session-token.ts` verifies the MAC with `timingSafeEqual` **before any
session lookup**, so a tampered or foreign-signed token is rejected even if its
`sid` names a real row. Rejected credentials may still trigger a throttled audit
database transaction. Verification then joins `sessions` to `users`,
rejects expired rows, and rejects `users.is_active = false`. Login rotates the token;
logout deletes the row. TTL is 30 days for both the row and the cookie; the cookie is
HTTP-only, SameSite=Lax, and `Secure` in production. Authorization is always re-checked
server-side per page/action (`can(...)`), independent of layout guards.

**Rotation.** Changing `BETTER_AUTH_SECRET` revokes every active session immediately and
needs no database work — that is the control the templates previously implied and did
not provide (finding G-S05 / ISS-212). Production fails closed if the secret is unset;
it never signs with a built-in constant. Sessions issued before ISS-212 are bare
64-hex values with no MAC; they are accepted only while `SESSION_TOKEN_LEGACY_ACCEPT`
is not `false`, and that switch should be set to `false` after one TTL has elapsed.

**Revocation and rejection signals.** An actor with `users:manage` can revoke a
user's sessions or all sessions from the admin users page; global revocation also
signs out the actor. Revocation deletes existing rows, but a login already in
progress can issue a new session afterward. In an incident, contain credential
access and repeat revocation as needed; this is not an issuance barrier. The
deletion and `sessions.revoked_user` or
`sessions.revoked_all` audit row (actor and count) commit together. Revocation is
serialized against containment (global/per-user revocation, role change/demotion,
deactivation, and expiry) with a transaction-scoped auth-containment advisory
lock. Inside the lock it re-verifies the presented cookie, current database
role/`isActive`, and session expiry before deleting and auditing; a stale action
fails closed with no success audit. Owner role changes take the owner-governance
lock before the auth lock. Signing-key rotation is not a database-coordinated
containment event across processes: an already-admitted request in an old process
that still holds the old key is a documented limit. The separate login-issuance
race remains. See [ADR-038](../adr/ADR-038-auth-containment-linearization.md). Missing
credentials do not generate a rejection event. Rejected credentials may generate
`security.session_rejected`, limited to one per hour for each of two categories
across the database. Non-blocking advisory locks prevent duplicate concurrent
writes; an attempt skipped while a failing writer holds the lock may be lost.
Each process also limits audit work to one outstanding operation per reason,
waits at most 250 ms for it, and applies a short retry cooldown; a timed-out
operation retains its slot until it completes. This bounds audit work per process,
not across an unbounded number of instances, and unknown-token session lookup
still uses the database. The best-effort event contains no credential and does
not count attempts. A missing session
row cannot prove whether it was revoked, expired, or never existed; an invalid
signature cannot distinguish forgery from rotation. Audit failure does not grant
authentication. See [identity-auth](../domains/identity-auth.md#sessions).

## Communications: contact PII, rate limits, unsubscribe secret (ISS-127)

The contact form and the newsletter list are the two places where a stranger can
make the application store something they typed. The controls:

**PII handling**

- A contact enquiry is stored **before** the store is notified, so a mail outage
  never loses it; the row is the record of truth and delivery state is tracked
  separately (`notification_status`, `acknowledgment_status`).
- Recipient addresses and message bodies are **never logged** at any level. The
  two transports do not log, the contact and newsletter services do not log, and
  the release audit scans the repository for address-shaped log arguments.
- `/admin/contact*` and `/admin/newsletter*` (including the CSV export) require a
  capability (`contact:manage`, `users:manage`); the export route returns a bare
  `403` for anyone else. Deleting a message is audited **without** its content.
- The unsubscribe page renders the address **masked** (`a••@example.test`).

**Consent records**

Both forms require explicit, server-validated acceptance of the privacy notice
and store the accepted legal version plus the acceptance timestamp. The version
is resolved server-side from the legal bundle the visitor was shown; a client
cannot choose it, and a missing acceptance is a refusal rather than a default.
See [legal compliance](../guides/LEGAL-COMPLIANCE.md).

**Rate limiting**

`rate_limit_buckets` is a single DB-backed fixed-window counter shared by both
public forms (10 minutes, 5 attempts). Every instance agrees on the count, so a
flood cannot multiply its budget by hitting several instances. Postgres evaluates
the incrementing upsert under a row lock, so concurrent requests cannot both read
the previous value. Keys are `scope:kind:digest`, where `digest` is a truncated
SHA-256 of the coarse fingerprint — a message body never becomes a key, and the
address or client IP is not stored in the clear even though the key is (unlike a
log line, which is transient). Keys are not logged. A limiter outage fails
**open** by design: a spam control must not take the contact form down; the
honeypot and the persisted row remain the boundary. Enforced by
`tests/unit/no-pii-logs.test.ts` and `tests/unit/rate-limit-buckets.test.ts`.

**Unsubscribe secret**

`UNSUBSCRIBE_SECRET` signs stateless unsubscribe links
(`HMAC-SHA256(email|consent_version|issued_at)`). Required in production and
blocked by the release gate when absent or shorter than 16 characters. Notes:

- Verification uses `timingSafeEqual` with a length check first, so the endpoint
  is not a byte-at-a-time oracle.
- Tokens expire after 180 days; a token from the future beyond a 5-minute skew is
  rejected so clock skew cannot make one permanent.
- Without the secret, production issues **no** link and the welcome email is
  skipped — a message with no way out is not sent.
- Rotating the secret invalidates every link already sent; that is an accepted
  consequence of statelessness, and it is recorded here so rotation is planned
  rather than discovered.
- The token is not a login: possession authorises one unsubscribe and reveals
  nothing else.

**Deliberate omissions**

No `List-Unsubscribe` headers, no double opt-in, no inbound email parsing, no
attachments. Each is a decision recorded in the issue and the email guide, not an
oversight.

## Data-subject export (ISS-163)

- `GET /api/v1/account/export` is scoped to the authenticated session user by
  id; no request field selects the subject. Unauthenticated calls get `401`.
- The bundle intentionally contains the subject's own orders, addresses,
  bookings, deliverable metadata, order consent receipts, and — only after email
  verification — newsletter state. It omits
  password/MFA secrets, sessions, provider payloads/external ids, storage keys,
  staff-only notes, and skipped deliverables.
- Newsletter rows are keyed only by email and registration does not verify
  address ownership, so the bundle omits them rather than let an account read a
  subscriber's state by registering their address. Historical orders with a
  null `user_id` (pre-ISS-180) need a verified ownership workflow before they
  can be included.
- Responses use `Cache-Control: no-store` and an attachment filename; the
  payload is never logged. The account security panel links to the endpoint.
- Cancellation/anonymization, rectification, and retention purge jobs are not
  implemented yet (ISS-163 remainder).

## ARCO requests (ISS-163 / ADR-043)

- `/admin/arco` requires `privacy:manage` (admin + owner); the page guard and
  every server action re-check the capability. The account API is session-scoped
  and rate-limited per account.
- Request rows store the subject email and the subject's details by design; the
  audit log stores only ids, type, status, and assignment. Request bodies and
  emails are never logged.
- Account requests are keyed by the authenticated user id. Offline requests keep
  `user_id = NULL` until staff verify identity; there is no target-user
  parameter on any private-data endpoint.
- `privacy_legal_holds` stores holds and audits placement/release. The retention
  run loads active holds and skips held entities; the skipped count is recorded.
- Retention defaults to dry-run (`RETENTION_MODE`), runs batched and idempotent,
  and anonymizes financial records rather than deleting aggregates. Audit rows
  are append-only by trigger; a non-elevated role reports the audit purge as
  skipped.
- Email verification/change tokens are 32 random bytes, stored as SHA-256 hashes,
  expire after 24 hours, are single-use, and are never logged or returned in an
  API response. A change revokes all sessions and writes an audit row.
- Deletion requires password re-authentication (plus TOTP when enabled) and the
  literal `DELETE` confirmation. A 30-day grace period follows; the request is
  cancellable until execution starts, and self-service is restricted to
  customers (staff accounts need owner approval).
- Execution is blocked while an order is `pending_payment`/`paid`/`processing`/
  `shipped` or a booking is `pending`/`confirmed` in the future. Anonymization is
  one DB transaction after file deletion; a storage failure leaves the request
  retryable rather than committing a half-deleted account. The executor
  deactivates the account before deleting files, re-checks the role and commerce
  blockers before anonymizing, and checkout re-checks `is_active` under a share
  lock. It keeps the pseudonymous `users` row, order totals,
  line items, and payment amounts while removing direct identifiers, clearing
  provider payloads/metadata, and deleting sessions and generated files.

## Commerce dashboard RBAC (ISS-117)

The admin portal re-checks capabilities **per page and per action**, independent of
the layout guard (ADR-005):

- Pages: `/admin/orders*` and `/admin/products*` require `orders:view_all` /
  `catalog:manage`; `/admin/sessions` requires `bookings:manage_all`;
  `/admin/customers*` and `/admin/newsletter` require `users:manage`;
  `/admin/jobs` requires `jobs:manage`; `/admin/deliverables` requires
  `orders:view_all` (its retry control additionally requires `jobs:manage`).
  Unauthenticated visitors are redirected to `/login`, authenticated users
  without the capability are redirected to `/admin`.
- Actions: `updateProductAction` / `archiveProductAction` throw
  `Forbidden: catalog:manage required` before any database access;
  `assignBookingAction` (target must be an active collaborator),
  `retryJobAction` (failed jobs only), and `getDeliverableDownloadUrlAction`
  enforce their capabilities before any mutation or presign; the
  assign/status actions keep their existing `orders:assign` /
  `orders:update_assigned` guards. The newsletter CSV export route returns a
  bare `403` (it is a route handler, not a page).
- Collaborator money separation is enforced at the query level:
  `OperationalAssignedOrder` (collaborator order views) selects operational
  columns only — `totalInCents`/`subtotalInCents` never leave the database layer
  (ISS-117 DASH-P1-AC-05). The Phase 2/3 surfaces extend this by construction:
  the sessions list joins no monetary columns (the `bookings` table has none),
  the customers list/detail and jobs/deliverables/newsletter screens select no
  totals for non-admin viewers, and every one of those routes redirects
  collaborators before rendering (DASH-P23-AC-04, integration- and E2E-proven).
  Monetary amounts appear only on admin-gated pages (`/admin/orders*`,
  `/admin/customers/[id]`).
- Product edits never hard-delete variants or options that orders, carts, or
  bookings reference; omitted variants are deactivated instead, preserving
  referential integrity of immutable snapshots.
- Regression guard: `tests/integration/admin-actions.test.ts` (collaborator and
  anonymous denials + real-DB update/retry/assign/CSV flows). E2E:
  `tests/e2e/admin-product-prompts.spec.ts`, `tests/e2e/admin-ops.spec.ts`.

## Headless API (ADR-031)

- **Dual auth:** `/api/v1/*` accepts `Authorization: Bearer <sessions.token>` and falls back to
  the session cookie. Bearer validation uses the same expiry/active-user query as the cookie.
  The API reads the cookie from the request object (not `next/headers`), so external clients
  need no cookies and handlers remain directly testable.
- **CORS allowlist:** `CORS_ALLOWED_ORIGINS` is exact-match (scheme + host + optional port).
  Allowlisted origins are reflected with `Vary: Origin` and credentials; a wildcard is never
  combined with credentials. With an allowlist configured, non-allowlisted browser origins get
  `403`. Server-to-server requests without `Origin` pass.
- **Cart possession:** `X-Cart-Id` is an unguessable UUID; guests authenticate carts by
  possession, the same model as the existing cookie. Authenticated callers always resolve to
  their own user cart.
- **Revenue opacity:** collaborator `/api/v1/admin/orders*` responses are built from
  `collaboratorService.getAssignedOrdersForCollaborator()` and contain no subtotal/total/
  line-price/payment-amount/revenue keys. Product, inventory, and reassignment endpoints require
  admin capabilities (`403` otherwise).
- **Ownership checks:** account order/booking/deliverable routes verify the resource belongs to
  the caller (or an admin) and return `404` for non-owned identifiers to prevent probing.
- **No secret exposure:** `payments.payload` (client secrets/redirect internals) is never
  serialized. Error responses use stable codes and do not include provider raw bodies.
- **Spec visibility:** `/spec` and `/spec/agent` are public by default; production deployments
  can set `SPEC_PUBLIC_ENABLED=false` to require an admin Bearer token.
- **API-only mode:** `HEADLESS_STOREFRONT_ONLY=true` 404s public storefront pages while keeping
  `/{locale}/admin`, `/{locale}/login`, `/api/*`, and `/spec*` available.

## Owner legal governance and consent (ISS-126)

`legal:manage` is owner-only on both legal pages and every action. Actions resolve
live sessions before parsing/legal data access; a submitted actor/role is ignored.
Business identity is public, but draft/history editing remains owner-only.
Settings revision and document version checks under row locks prevent lost edits.
Changes and audit writes commit together. Publication requires explicit review
and clean copy/identity/tokens; the immutable publication table retains content,
while document audit/log/error outputs contain only hashes/IDs/lifecycle metadata.
Identity audits contain before/after business fields, never customer data or secrets.
All document text and previews are escaped; HTTP(S)-only identity links prevent
script URLs. No raw HTML editor or history deletion API is exposed. Archive
appends an immutable withdrawal boundary; owner-only CAS restore increments
version and clears review without reviving pre-archive publication. Published
rows are verified against immutable content/version/reviewer/date before public
rendering. A mismatch selects safe history/draft with a conspicuous warning and
still blocks readiness. Unknown settings/outages retain a visible pending
statutory-identity block; generic outage logs coalesce per process.

Public web/API checkout requires both server-validated acceptances, reads legal
versions uncached for new orders, and stores server time/IDs atomically on the order. Client
version/time fields cannot override them. Replays preserve original acceptance;
legacy NULLs are never backfilled, and `demo:` IDs cannot be confused with reviewed
live acceptance. Marketing consent remains separate (ISS-127). Missing API
acceptance is 422; unknown/unready live legal data is 503 with no new order write.
Settled/pending replays validate input/acceptance but keep their original snapshot
without requiring today's legal readiness. Cancelled retries that need new orders
are gated again. Separate policy links/labels avoid accidental checkbox toggles.

The direct read-only legal checker and dashboard use identical both-locale rules.
Live failures block release; known demo warns; unavailable DB/missing settings
always block because mode is unknown. Preflight no longer trusts seed presence;
the workflow rechecks readiness after migration/seed before deployment. Only the
pre-backup stage may defer an entirely absent legal schema when a reachable DB's
readable journal matches the committed prefix/hash/timestamps/count and proves
0007 expand pending. Missing/ambiguous journals, partial/already-migrated broken
schema and outages never qualify; strict checker/audit/post-migration enforcement
is unchanged. Production known-demo acceptance remains an open product/legal
decision, not an environment-based prohibition silently added here. Existing
ISS-118 checks and migration exemptions are not weakened: migration-only skip
flags do not suppress the legal check. Actual production legal review remains an
operator responsibility, not a certification performed by software.

Contract migration 0013 stages audit row and truncate guards for non-superuser
roles. The existing actor foreign key may be nulled by user deletion; owners and
superusers can bypass the guards. Separate effective grants, retention approval,
external audit export and deployment verification remain required (ADR-042).
The preliminary RLS transaction helper is not yet used by application paths and
is not a claim that application RLS protects production.

Release environment checks require explicit runtime and direct URLs with
`sslmode=verify-full&sslrootcert=system`, distinct configured usernames and a
non-pooled direct endpoint. The GitHub production audit copy of `DATABASE_URL`
is now `PROD_DATABASE_URL`; it is no longer the direct credential. These are
static checks only: inspect effective roles and independently verify the runtime
Vercel value, client certificate validation, CA trust and pooler transport.
