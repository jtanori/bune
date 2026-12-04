# Domain: Identity & Authentication

Source of truth: `src/infrastructure/db/schema.ts` (`users`, `sessions`), `src/modules/identity/`,
`src/modules/auth/service.ts`, `src/app/actions/auth.ts`.

## Responsibilities

Registration, credential login, session cookie issuance/validation, MFA settings and sign-in enforcement.

## Tables

- `users(id uuid pk, email unique, password_hash, role, is_active, mfa_secret, mfa_enabled, timestamps)`
- `sessions(id uuid pk, user_id -> users cascade, token unique, expires_at, created_at)`

## Password hashing

- Canonical format: `scrypt:<salt hex>:<derived key hex>` (`modules/identity/password.ts`; 16-byte salt, 64-byte key).
- `modules/identity/auth-session.ts` accepts the canonical 3-part form and the legacy 2-part `salt:key` form,
  so accounts created by earlier seeds keep working; comparisons use `timingSafeEqual`.

## Sessions

- Cookie `commerce_session_user` (`SESSION_COOKIE_NAME`): opaque DB-backed token (no identity
  fields), `httpOnly`, `sameSite=lax`, 30-day expiry (`Secure` in production).
- `getCurrentUser()` resolves the token through `sessions` + `users` and rejects inactive/missing
  users and expired rows.
- Known risk: the admin layout reads the role from the cookie payload. A forged cookie cannot pass
  `getCurrentUser`, but it can satisfy the layout's local JSON parse. Follow-up: sign the cookie or validate
  via `getCurrentUser` in the layout.

## MFA (TOTP)

- `modules/identity/totp.ts`: RFC 6238 HMAC-SHA1, 30-second step, 6 digits, 20-byte secret.
- Verification accepts the current counter +/-1 step (ISS-109), constant-time compare.
- Enrolment: account page -> `actions/portal.ts` sets `mfa_enabled/mfa_secret`.
- Enforcement: `loginAction` requires a valid `totp` field when enabled; the login page exposes it (`Auth.totpLabel`).

## Known limitations

- No password reset flow, no login rate limiting, no TOTP replay cache (a code is valid for its window).
- Admins cannot force MFA enrolment.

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
