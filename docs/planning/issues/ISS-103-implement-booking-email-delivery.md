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
