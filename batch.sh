#!/usr/bin/env bash
set -euo pipefail

mkdir -p docs/planning/epics
mkdir -p docs/planning/issues
mkdir -p scripts

echo "-> Writing Epic: docs/planning/epics/EPIC-010-post-baseline-hardening.md..."
cat <<'EOF' > docs/planning/epics/EPIC-010-post-baseline-hardening.md
# EPIC-010: Post-Baseline Production Hardening (FUNCTIONAL to FINISHED)

- **Status**: Open
- **Baseline Commit**: `bed0a78`
- **Audit Reference**: Codebase Reality Audit (2026-12-02)

## Objective
Transition the remaining 6 `FUNCTIONAL` subsystems identified in the post-baseline Reality Audit (`Auth/MFA`, `Booking Lifecycle Jobs`, `Booking Emails`, `Theme Slot/Screen Wiring`, `Outbound Payment Intents`, and `Test Harness Hardening`) to `FINISHED` status with full automated test evidence.

## Child Issues
- [ ] `ISS-101`: Enforce TOTP MFA verification during sign-in
- [ ] `ISS-102`: Schedule & wire booking lifecycle background jobs (slot expiry & reminders)
- [ ] `ISS-103`: Replace stubbed booking email logger with real SMTP/Mailpit templates
- [ ] `ISS-104`: Wire `<StoreSlot>` and `<CommerceScreen>` into storefront routes
- [ ] `ISS-105`: Implement outbound payment intent/session creation for Stripe & Conekta
- [ ] `ISS-106`: Harden test harness: source-referenced i18n key scanner & Jitsi unit tests
- [ ] `ISS-107`: Replace `reports/latest.md` symlink with portable file copy in `scripts/verify.sh`
EOF

echo "-> Writing ISS-101: Enforce TOTP MFA verification during sign-in..."
cat <<'EOF' > docs/planning/issues/ISS-101-enforce-mfa-at-signin.md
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
EOF

echo "-> Writing ISS-102: Schedule & wire booking lifecycle background jobs..."
cat <<'EOF' > docs/planning/issues/ISS-102-wire-booking-lifecycle-jobs.md
# ISS-102: Schedule & wire booking lifecycle background jobs (slot expiry & reminders)

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P1 (Critical)
- **Labels**: `booking`, `jobs`, `hardening`
- **Subsystem**: `src/modules/booking/jobs.ts`, `src/modules/booking/service.ts`, `src/modules/jobs/worker.ts`, `src/app/api/jobs/process/route.ts`

## Problem & Audit Evidence
- `reserveSlotForCheckout` inserts a `pending` booking holding the slot, and `processExpiredPendingBookings` exists in `src/modules/booking/jobs.ts`, but it has zero callers.
- `src/modules/jobs/worker.ts` only registers the `"deliverables"` queue handler; no `"bookings"` queue handler is registered.
- Confirming a booking does not enqueue `-24h` / `-1h` reminder jobs into the `jobs` table.

## Scope & Implementation Plan
1. Register a `"bookings"` queue handler in `src/modules/jobs/worker.ts` supporting payload types:
   - `booking_expiry`: releases a `pending` booking if it is still `pending` after 15 minutes.
   - `booking_reminder`: dispatches `-24h` or `-1h` reminder email for a `confirmed` booking.
2. In `reserveSlotForCheckout` (`src/modules/booking/service.ts`), enqueue a `booking_expiry` job scheduled for `now + 15m` (or invoke `processExpiredPendingBookings()` during `/api/jobs/process` runs).
3. In `confirmBookingForOrder` (`src/modules/booking/service.ts`), enqueue `booking_reminder` jobs for the confirmed session.
4. Ensure `/api/jobs/process` processes both `"deliverables"` and `"bookings"` queues (plus sweeps expired pending bookings).
5. Add integration tests in `tests/integration/booking-jobs.test.ts`.

## Acceptance Criteria
- [ ] A `pending` booking older than 15 minutes is automatically transitioned to `cancelled` when the job worker / `/api/jobs/process` runs.
- [ ] Once expired, the time slot becomes available again in `getAvailableSlotsForVariant`.
- [ ] Confirming a booking enqueues reminder job rows in the `jobs` table.
- [ ] Integration tests in `tests/integration/booking-jobs.test.ts` pass against live PostgreSQL.

## Verification
~~~bash
npm run typecheck
npx vitest run tests/integration/booking-jobs.test.ts
~~~
EOF

echo "-> Writing ISS-103: Replace stubbed booking email logger with real SMTP/Mailpit templates..."
cat <<'EOF' > docs/planning/issues/ISS-103-implement-booking-email-delivery.md
# ISS-103: Replace stubbed booking email logger with real SMTP/Mailpit templates

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P1 (High)
- **Labels**: `booking`, `email`, `hardening`
- **Subsystem**: `src/modules/booking/email.ts`, `src/modules/email/`

## Problem & Audit Evidence
`src/modules/booking/email.ts:15-20` currently logs notifications via `console.log` instead of dispatching real emails through the verified mailer in `src/modules/email/`.

## Scope & Implementation Plan
1. Update `sendBookingEmail` in `src/modules/booking/email.ts` to format subject and HTML/text bodies for:
   - `booking_confirmed` (including scheduled UTC time, Jitsi video URL, and voice-only fallback URL)
   - `booking_rescheduled`
   - `booking_cancelled`
   - `booking_reminder_24h` / `booking_reminder_1h`
2. Dispatch the email using the existing `src/modules/email/` service so all messages are delivered to Mailpit (`localhost:1026` / HTTP API `:8026`).
3. Wire `sendBookingEmail` into `confirmBookingForOrder`, `rescheduleBooking`, and `cancelBooking` in `src/modules/booking/service.ts`.
4. Add an integration test in `tests/integration/booking-email.test.ts` that queries Mailpit's `/api/v1/messages` endpoint to verify delivery and Jitsi link presence.

## Acceptance Criteria
- [ ] `sendBookingEmail` contains zero stubbed `console.log`-only paths and uses the real email transport.
- [ ] Confirming, rescheduling, or cancelling a booking delivers an email to Mailpit containing the booking number and Jitsi meeting link.
- [ ] Integration test asserts message receipt in Mailpit (`http://localhost:8026/api/v1/messages`).

## Verification
~~~bash
npm run typecheck
npx vitest run tests/integration/booking-email.test.ts
~~~
EOF

echo "-> Writing ISS-104: Wire <StoreSlot> and <CommerceScreen> into storefront routes..."
cat <<'EOF' > docs/planning/issues/ISS-104-wire-store-slots-and-commerce-screens.md
# ISS-104: Wire <StoreSlot> and <CommerceScreen> into storefront routes

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P2 (Medium)
- **Labels**: `theming`, `storefront`, `extensibility`
- **Subsystem**: `src/themes/`, `src/app/[locale]/`, `src/components/`

## Problem & Audit Evidence
`src/themes/slot-registry.tsx` (`<StoreSlot>`) and `src/themes/screen-registry.tsx` (`<CommerceScreen>`) are implemented and unit-tested, and the CLI importers work, but zero storefront pages or components currently render `<StoreSlot>` or `<CommerceScreen>`. Registered overrides therefore have no effect on the rendered UI.

## Scope & Implementation Plan
1. Wrap the default storefront page views with `<CommerceScreen name="..." props={...} fallback={<DefaultPageView />} />`:
   - `src/app/[locale]/page.tsx` (`LandingScreen`)
   - `src/app/[locale]/catalog/page.tsx` (`CatalogScreen`)
   - `src/app/[locale]/products/[slug]/page.tsx` (`ProductDetailScreen`)
2. Wrap key replaceable storefront sections with `<StoreSlot name="..." props={...} fallback={...} />`:
   - `hero` slot in the landing page hero section
   - `product-card` slot in catalog/featured product cards
   - `navbar` / `footer` slots in `src/components/layout/`
3. Add a unit/integration render test and E2E check confirming that when a `ThemePack` or `CommerceScreensPack` is registered, the custom override renders in place of the fallback, and when none is registered, the default storefront renders unchanged.

## Acceptance Criteria
- [ ] Default storefront renders 100% identically when no custom pack is registered (all existing 7 E2E tests pass).
- [ ] Registering a slot override (e.g., `hero` or `product-card` from `atelierSampleThemePack`) replaces the corresponding section.
- [ ] Registering a screen override (e.g., `LandingScreen` from `editorialReferenceScreensPack`) replaces the corresponding screen.

## Verification
~~~bash
npm run typecheck
npm run test:unit
npm run test:e2e
~~~
EOF

echo "-> Writing ISS-105: Implement outbound payment intent/session creation..."
cat <<'EOF' > docs/planning/issues/ISS-105-outbound-payment-intent-creation.md
# ISS-105: Implement outbound payment intent/session creation for Stripe & Conekta

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P2 (Medium)
- **Labels**: `payments`, `checkout`, `hardening`
- **Subsystem**: `src/modules/payments/`, `src/app/actions/commerce.ts`

## Problem & Audit Evidence
`src/modules/payments/{stripe,conekta,service}.ts` implement real HMAC-SHA256 webhook verification, replay protection (`processed_webhook_events`), and stock commit/release, but lack outbound HTTP calls (`fetch` to Stripe `/v1/checkout/sessions` or `/v1/payment_intents` and Conekta `/orders`) to initiate a payment session during checkout when provider API keys are configured.

## Scope & Implementation Plan
1. Add outbound session/intent creation methods to `src/modules/payments/stripe.ts` and `src/modules/payments/conekta.ts` using native `fetch` (zero bloated SDK dependencies required, or lightweight typed REST calls):
   - When `STRIPE_SECRET_KEY` / `CONEKTA_PRIVATE_KEY` is configured, perform the outbound POST request to create the payment intent/checkout session and store the returned `externalId` / `redirectUrl`.
   - When keys are absent (`not_configured`), preserve the deterministic `test` provider flow for local development and CI.
2. Wire outbound session creation into the checkout service.
3. Add unit tests with mocked `fetch` verifying exact Stripe and Conekta request headers, payloads, and error handling.

## Acceptance Criteria
- [ ] Stripe adapter constructs and sends a valid `application/x-www-form-urlencoded` request to `https://api.stripe.com/v1/payment_intents` (or `/v1/checkout/sessions`) when `STRIPE_SECRET_KEY` is set.
- [ ] Conekta adapter constructs and sends a valid JSON request to `https://api.conekta.io/orders` when `CONEKTA_PRIVATE_KEY` is set.
- [ ] Unconfigured environments explicitly report `not_configured` and continue to support the `test` payment adapter in E2E/integration tests.
- [ ] Unit tests verify outbound request formatting, response parsing, and failure handling.

## Verification
~~~bash
npm run typecheck
npx vitest run tests/unit/payments-outbound.test.ts
npm run test:integration
~~~
EOF

echo "-> Writing ISS-106: Harden test harness (i18n key-usage scanner & Jitsi unit tests)..."
cat <<'EOF' > docs/planning/issues/ISS-106-harden-i18n-scanner-and-jitsi-tests.md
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
EOF

echo "-> Writing ISS-107: Replace reports/latest.md symlink with portable copy..."
cat <<'EOF' > docs/planning/issues/ISS-107-portable-reports-latest.md
# ISS-107: Replace reports/latest.md symlink with portable file copy in scripts/verify.sh

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P3 (Low)
- **Labels**: `operations`, `housekeeping`
- **Subsystem**: `reports/latest.md`, `scripts/verify.sh`

## Problem & Audit Evidence
`reports/latest.md` is committed as a symbolic link. On Windows clones (`core.symlinks=false`), archive exports, or certain backup tools, symlinks can degrade into plain-text path strings or fail checkout.

## Scope & Implementation Plan
1. Remove the symbolic link at `reports/latest.md` and replace it with a regular file copy (`cp "$REPORT_FILE" reports/latest.md`).
2. Update `scripts/verify.sh` so that every verification run copies (rather than symlinks) the newly generated timestamped report to `reports/latest.md`.

## Acceptance Criteria
- [ ] `test ! -L reports/latest.md && test -f reports/latest.md` exits 0 (`reports/latest.md` is a regular file, not a symlink).
- [ ] `scripts/verify.sh` writes `reports/latest.md` via `cp -f`.

## Verification
~~~bash
test ! -L reports/latest.md && test -f reports/latest.md
~~~
EOF

echo "-> Writing scripts/sync-github-issues.sh (optional GitHub CLI uploader)..."
cat <<'EOF' > scripts/sync-github-issues.sh
#!/usr/bin/env bash
set -euo pipefail

if ! command -v gh >/dev/null 2>&1; then
  echo "Error: GitHub CLI ('gh') is not installed. Issue files are saved locally in docs/planning/issues/."
  exit 1
fi

if ! gh auth status >/dev/null 2>&1; then
  echo "Error: Not authenticated with 'gh'. Run 'gh auth login' first."
  exit 1
fi

echo "Creating Epic EPIC-010 on GitHub..."
gh issue create \
  --title "EPIC-010: Post-Baseline Production Hardening (FUNCTIONAL to FINISHED)" \
  --body-file "docs/planning/epics/EPIC-010-post-baseline-hardening.md"

for issue_file in docs/planning/issues/ISS-10*.md; do
  title=$(head -n 1 "$issue_file" | sed 's/^# //')
  echo "Creating GitHub Issue: $title..."
  gh issue create \
    --title "$title" \
    --body-file "$issue_file"
done

echo "All hardening issues synced to GitHub Issues!"
EOF
chmod +x scripts/sync-github-issues.sh

echo "================================================================="
echo "  Generated 1 Epic + 7 Issues in docs/planning/{epics,issues}/   "
echo "  To push to GitHub Issues (when remote is set), run:            "
echo "    bash scripts/sync-github-issues.sh                           "
echo "================================================================="