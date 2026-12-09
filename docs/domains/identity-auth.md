# Domain: Identity & Authentication

Source of truth: `src/infrastructure/db/schema.ts` (`users`, `sessions`), `src/modules/identity/`,
`src/modules/auth/service.ts`, `src/app/actions/auth.ts`.

## Responsibilities

Registration, credential login, session cookie issuance/validation, MFA settings and sign-in enforcement.

## Tables

- `users(id uuid pk, email unique, password_hash, role, is_active, mfa_secret, mfa_enabled, timestamps)`
  - `role` is constrained to `customer`, `collaborator`, `admin`, `owner`.
- `sessions(id uuid pk, user_id -> users cascade, token unique, expires_at, created_at)`
- `app_settings(key varchar pk, value jsonb, updated_at)` — `owner_governance` is the lock row
  for owner mutations.
- `admin_audit_log(id uuid pk, actor_user_id -> users set null, action, entity_type, entity_id, before, after, created_at)` — append-only role/owner audit trail.

## Password hashing

- Canonical format: `scrypt:<salt hex>:<derived key hex>` (`modules/identity/password.ts`; 16-byte salt, 64-byte key).
- `modules/identity/auth-session.ts` accepts the canonical 3-part form and the legacy 2-part `salt:key` form,
  so accounts created by earlier seeds keep working; comparisons use `timingSafeEqual`.

## Sessions

- Cookie `commerce_session_user` (`SESSION_COOKIE_NAME`): opaque DB-backed token (no identity
  fields), `httpOnly`, `sameSite=lax`, 30-day expiry (`Secure` in production).
- `getCurrentUser()` resolves the token through `sessions` + `users` and rejects inactive/missing
  users and expired rows.
- Administrators with `users:manage` can revoke a user's sessions or all sessions
  on the users page. Global revocation includes the acting administrator. Each
  deletion and `sessions` audit event (actor and deleted count) commit together.
  Revocation does not change user or owner roles and does not rotate the signing key.
  It deletes rows present at that point; a sign-in already in progress can issue
  a new session afterward. During incident response, contain credential access
  and repeat revocation as needed; this is not an issuance barrier.
- Revocation actions are linearized against containment. Inside a
  transaction-scoped auth-containment advisory lock, the action re-verifies the
  presented cookie token, re-reads the current `users` role and `isActive`, and
  checks `sessions.expiresAt`; deletion and the audit row then commit together.
  If containment (global/per-user revocation, role change/demotion, deactivation,
  or expiry) commits first, the stale action throws `Forbidden` and writes no
  success audit. If the action commits first, its count and audit are the
  linearization point. Owner-governance role changes take the owner lock before
  the auth lock; revocation takes only the auth lock. Signing-key rotation is
  re-verified in-process by the token check, but a request already admitted in an
  old process that still holds the old key is not fenced by the database lock;
  rotate through a DB-backed containment epoch if that guarantee is required.
  The separate sign-in issuance race above remains.
  See [ADR-038](../adr/ADR-038-auth-containment-linearization.md).
- `inspectSessionToken` distinguishes a missing credential, `unknown` (no active
  matching row, including expired, inactive, or deleted sessions), and
  `revoked_or_rotated` (unverifiable credential, including forged or old signatures).
  Those categories cannot prove why a credential failed. A missing cookie is silent;
  rejected credentials produce at most one `security.session_rejected` audit row
  per hour per category across the database. Non-blocking transaction-scoped
  advisory locks prevent concurrent duplicate writes without queueing on the lock.
  If the lock holder fails, attempts skipped while it held the lock are lost; a
  later rejection can retry. The signal stores only the category, never the token;
  audit failures are logged without credentials and do not authenticate the request.
  A process-local guard allows one outstanding audit operation per reason, waits
  at most 250 ms for it, and backs off for 60 seconds after success or 5 seconds
  after failure/lock contention; a hung operation retains its slot until it ends.
  Other instances have their own guard and the database still enforces the global
  hourly cap. Unknown-token session lookups still require the database. This is
  best-effort telemetry: it does not count attempts or identify affected users.
- The cookie contains no identity fields and no role. `getCurrentUser()` is the only authority;
  the admin layout calls it and rejects inactive/expired sessions. There is no trusted cookie JSON.
- The actor's role is never read from a request body, form field, header, JWT claim, or client
  state. The only form-supplied role is the target role in user management, validated against
  `ASSIGNABLE_ROLES` and the actor's capabilities.

## Roles and owner governance (ISS-124)

- `customer` → no portal capabilities.
- `collaborator` → assigned orders/bookings only; no financial totals.
- `admin` → store operations, including `users:manage`, `contact:manage`, and `privacy:manage`; cannot touch owner rows.
- `owner` → every admin capability plus `legal:manage` and `owners:manage`.
- Only `owners:manage` may assign/revoke owner or modify an owner row. The last active owner
  cannot be demoted or deactivated. Mutations lock `app_settings('owner_governance')` with
  `SELECT ... FOR UPDATE`, re-check the owner count, and write `admin_audit_log`.
- The first owner is established by the one-time `/[locale]/owner-setup` claim
  (`OWNER_SETUP_TOKEN`, optional `OWNER_SETUP_EMAIL`) or the `scripts/promote-owner.ts`
  break-glass CLI. Public registration always creates `customer`.

## Email ownership (ISS-163)

- `users.email_verified_at` is set only by confirming a single-use token sent to
  the address; registration and ordinary sign-in do not set it.
- `email_verification_tokens` stores a SHA-256 hash, purpose (`verify` /
  `change_email`), 24-hour expiry, and consumption timestamp. A new token for the
  same user+purpose consumes the previous one.
- Changing the email requires password (and TOTP when enabled) re-authentication,
  sends the confirmation to the **new** address, and only then swaps the address,
  revokes every session, and audits `identity.email_changed`.
- The account security tab exposes verification and change; the email link lands
  on `/[locale]/account/verify-email`, which confirms with a POST (mail scanners
  prefetching a GET do not mutate the account).

## MFA (TOTP)

- `modules/identity/totp.ts`: RFC 6238 HMAC-SHA1, 30-second step, 6 digits, 20-byte secret.
- Verification accepts the current counter +/-1 step (ISS-109), constant-time compare.
- Enrolment: account page -> `actions/portal.ts` sets `mfa_enabled/mfa_secret`.
- Enforcement: `loginAction` requires a valid `totp` field when enabled; the login page exposes it (`Auth.totpLabel`).

## Known limitations

- No password reset flow, no login rate limiting, no TOTP replay cache (a code is valid for its window).
- MFA enrolment is not forced for admins or owners yet (recommended follow-up).
- The owner-claim rate limiter is per serverless instance; the 32+ byte token and zero-owner
  invariant are the primary controls.

## Tests

`tests/integration/auth.test.ts` (5), `tests/integration/auth-session.test.ts` (1), `tests/unit/totp.test.ts` (4).

## Session transport

Login and registration issue a DB-backed session token (`modules/identity/service.ts`)
and store only that token in the `commerce_session_user` cookie. `getCurrentUser()`
resolves the token through `sessions` + `users`, enforcing expiry and `is_active`.
Forged legacy JSON cookies no longer authenticate. `logoutAction` invalidates the row
before clearing the cookie.

### Headless API (ADR-031)

`/api/v1/auth/register|login|logout|me` issue and validate the **same** `sessions` rows. API
routes check `Authorization: Bearer <token>` first and fall back to the cookie, then resolve via
`getUserForSessionToken()` (expiry + active user). `login` supports `totpCode` and returns
`{ token, expiresAt, user }`; `logout` deletes the token and clears the cookie. `COOKIE_DOMAIN`
is honored when setting the cookie for multi-subdomain deployments. No parallel auth system is
introduced.

### Legal owner surfaces (ISS-126)

`legal:manage` now gates `/[locale]/admin/settings/legal`, `/admin/compliance`
and all `actions/legal.ts` mutations, independently of layout/navigation.
Inactive/expired/demoted owners are resolved from the live session and rejected.
No form-supplied actor/role authorizes an edit. Identity, mode/pack and document
changes are transactionally audited; these controls do not change owner bootstrap
or last-active-owner governance. Real-session access tests live in
`legal-admin.test.ts`, `checkout-consent.test.ts` and `legal-owner.spec.ts`.

Session-rejection audit write failures use a fixed log message without serializing exception details.
