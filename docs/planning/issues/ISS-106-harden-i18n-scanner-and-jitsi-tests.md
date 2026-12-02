# ISS-106: Harden test harness: source-referenced i18n key scanner & Jitsi unit tests

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P2 (Medium)
- **Labels**: `testing`, `i18n`, `booking`
- **Subsystem**: `tests/unit/i18n.test.ts`, `tests/unit/booking-jitsi.test.ts`, `playwright.config.ts`

## Problem & Audit Evidence
1. During the Reality Audit, 27 keys referenced in collaborator/booking pages were missing from `messages/{en,es-MX}.json` because `tests/unit/i18n.test.ts` only checked that `en.json` and `es-MX.json` matched each other, not that every key referenced in `src/` existed in the catalogs.
2. `src/modules/booking/jitsi.ts` has 0 unit tests.

## Scope & Implementation Plan
1. Expand `tests/unit/i18n.test.ts` to scan all `.ts` and `.tsx` files in `src/` for `useTranslations("Namespace")` / `getTranslations("Namespace")` and static `t("key")` calls, asserting that every referenced `Namespace.key` exists in `messages/en.json` and `messages/es-MX.json`.
2. Create `tests/unit/booking-jitsi.test.ts` verifying:
   - Room name sanitization and unguessable hex suffix (`cs-<bookingNumber>-<8hex>`).
   - Custom `JITSI_BASE_URL` environment variable override and trailing-slash normalization.
   - Voice-only fallback URL query and hash parameters (`?config.startWithVideoMuted=true#config.startAudioOnly=true`).
3. Ensure `playwright.config.ts` retains `timeout: 60_000` and `retries: process.env.CI ? 2 : 1`.

## Acceptance Criteria
- [ ] `tests/unit/i18n.test.ts` fails immediately if any static `t("...")` call in `src/` references an undefined catalog key.
- [ ] `tests/unit/booking-jitsi.test.ts` passes with 100% coverage of `src/modules/booking/jitsi.ts`.
- [ ] `playwright.config.ts` has `timeout: 60_000` and `retries` configured.

## Verification
~~~bash
npm run typecheck
npx vitest run tests/unit/i18n.test.ts tests/unit/booking-jitsi.test.ts
~~~
