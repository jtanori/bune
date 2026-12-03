# ISS-101: Enforce TOTP MFA verification during sign-in

- **Status**: Done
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
- [x] A user with `mfaEnabled = false` can sign in with email + password as before.
      — `auth-mfa.test.ts` AC1 test; Gate 4 ✓ run 47062942666.
- [x] A user with `mfaEnabled = true` and a valid `mfaSecret` is rejected if they sign in without a valid TOTP code.
      — AC2 tests (no code / out-of-window code / missing-secret fail-closed); Gate 4 ✓ run 47062942666.
- [x] A user with `mfaEnabled = true` succeeds when providing a valid current TOTP code generated from `user.mfaSecret`.
      — AC3 test with real `generateTOTPCode`; Gate 4 ✓ run 47062942666.
- [x] Integration test suite `tests/integration/auth-mfa.test.ts` passes against live PostgreSQL.
      — CI run [47062942666](https://github.com/jtanori/com/actions/runs/47062942666),
      Gate 4 ✓ (suite executed post-seed; 5 tests).

## Verification
~~~bash
npm run typecheck
npx vitest run tests/integration/auth-mfa.test.ts
~~~

## Audit & Evidence — 2026-12-03 (tracker reconciliation)

Status corrected Open → In progress. This issue is NOT fully stale: the implementation and
login UI are on disk and verified, but the AC-4 integration test was never authored. The
`[x]` in the EPIC-010 checklist was premature and has been reverted with a note.

Environment: Arena sandbox (Linux, Node v22.22.3). No Docker — Static + Unit only; the
integration level was NOT re-run here.

Commands executed:
- `npm run typecheck` → PASS
- `npm run test:unit` → PASS (21 files, 76 tests; includes totp.test.ts, 4 tests)
- `grep -il "mfa\|totp" tests/integration/*.ts` → no matches (only tests/unit/totp.test.ts
  references TOTP anywhere in the suites)

Verified today:
- AC1-AC3 code paths exist: `loginAction` checks `mfaEnabled`/`mfaSecret` and rejects missing
  or invalid codes (src/app/actions/auth.ts:30-39, redirect `error=invalid_totp`); the login
  UI collects the code (src/app/[locale]/login/page.tsx:51-56, localized `totpLabel`).
- Unit-level TOTP behavior (incl. ISS-109 ±1 drift tolerance) is green.

Remaining work (blocks Done):
1. Author `tests/integration/auth-mfa.test.ts` covering AC1-AC3 against live PostgreSQL:
   mfaEnabled=false signs in with email+password; mfaEnabled=true rejected without a valid
   code; mfaEnabled=true succeeds with a valid current TOTP.
2. Run `npx vitest run tests/integration/auth-mfa.test.ts` on a Docker-capable host and
   capture an evidence record per EVIDENCE-STANDARD.

Note: per VERIFICATION-STANDARD §2, auth flows require real-infrastructure evidence — unit
tests alone cannot close this issue.

## Resolution — 2026-12-03 (PR #30, closed)

Both remaining items are done:

1. **Suite authored**: `tests/integration/auth-mfa.test.ts` — 5 tests covering AC1-AC3:
   MFA-disabled email+password sign-in (session cookie issued + validated via
   `getUserForSessionToken`); MFA-enabled rejection without a code, with an out-of-window
   (±1 step, `generateTOTPCodeAtStep(secret, -2)`) code, and fail-closed when enabled
   without a secret (each asserting `error=invalid_totp`, zero session rows, no cookie);
   MFA-enabled success with a real current `generateTOTPCode`.
   Real infrastructure throughout — Postgres, scrypt, RFC 6238 module, the actual
   `loginAction`, the actual `redirect()` throw (digest format probed empirically). The
   only mock is `next/headers`' cookie sink (no request scope when invoking a server
   action directly from vitest); it replaces plumbing, not behavior.
2. **Executed on live PostgreSQL via CI** (no Docker in the authoring sandbox):
   CI run [47062942666](https://github.com/jtanori/com/actions/runs/47062942666)
   (PR #30 head `93e397d`) — **Gate 4 "Live Integration Tests" ✓** (runs the seeded-DB
   integration suite including this file); all six gates ✓, first attempt.

AC-1..AC-4 all evidenced → Status **Done**.
