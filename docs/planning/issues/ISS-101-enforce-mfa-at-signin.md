# ISS-101: Enforce TOTP MFA verification during sign-in

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P1 (Critical)
- **Labels**: `security`, `auth`, `hardening`
- **Subsystem**: `src/modules/identity/`, `src/modules/auth/`, `src/app/actions/auth.ts`

## Problem & Audit Evidence
`src/modules/identity/totp.ts` implements real RFC 6238 HMAC-SHA1 TOTP generation and verification, and users can enable MFA and store secrets in `users.mfaSecret` / `users.mfaEnabled`. However, `loginAction` in `src/app/actions/auth.ts` only verifies the password and never invokes `verifyTOTPCode`.

## Scope & Implementation Plan
1. Update `loginAction` (`src/app/actions/auth.ts`) and underlying session authentication:
   - Check if `user.mfaEnabled` is `true` and `user.mfaSecret` is non-null.
   - If enabled and no `totpCode` is provided in `FormData`, return an MFA challenge state (`{ mfaRequired: true }`) or require the `totpCode` field on the login form.
   - Verify the submitted code via `verifyTOTPCode(user.mfaSecret, totpCode)`.
   - Reject sign-in with a clear localized error if the TOTP code is missing or invalid.
2. Update the login UI (`src/app/[locale]/login/page.tsx`) to accept an optional 6-digit authenticator code (or step-2 prompt when MFA is required).
3. Add integration tests in `tests/integration/auth-mfa.test.ts`.

## Acceptance Criteria
- [ ] A user with `mfaEnabled = false` can sign in with email + password as before.
- [ ] A user with `mfaEnabled = true` and a valid `mfaSecret` is rejected if they sign in without a valid TOTP code.
- [ ] A user with `mfaEnabled = true` succeeds when providing a valid current TOTP code generated from `user.mfaSecret`.
- [ ] Integration test suite `tests/integration/auth-mfa.test.ts` passes against live PostgreSQL.

## Verification
~~~bash
npm run typecheck
npx vitest run tests/integration/auth-mfa.test.ts
~~~
