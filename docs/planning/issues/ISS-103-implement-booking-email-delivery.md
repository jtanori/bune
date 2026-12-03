# ISS-103: Replace stubbed booking email logger with real SMTP/Mailpit templates

- **Status**: Done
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
- [x] `sendBookingEmail` contains zero stubbed `console.log`-only paths and uses the real email transport.
- [x] Confirming, rescheduling, or cancelling a booking delivers an email to Mailpit containing the booking number and Jitsi meeting link. ~~(GAP: reminder path only — see audit note.)~~ **Gap closed 2026-12-03**: `dispatchBookingLifecycleEmail` wired into all three service functions; CI run [47091895570](https://github.com/jtanori/com/actions/runs/47091895570) Gate 4 asserts delivered subject/recipient and body content (booking number + `meet.jit.si` links) for confirm, reschedule, and cancel.
- [x] Integration test asserts message receipt in Mailpit (`http://localhost:8026/api/v1/messages`). ~~(Generic mail-service test exists; booking-flow test missing — see audit note.)~~ **Closed 2026-12-03**: `tests/integration/booking-email.test.ts` (2 tests) asserts receipt via the Mailpit list + single-message endpoints, including the guest-email fallback and booking-row precedence branches; green in the same run.

## CI evidence — 2026-12-03

PR #37, run [47091895570](https://github.com/jtanori/com/actions/runs/47091895570) at head
`7275fcf`: **all six gates ✓**, including Gate 4 with the real Mailpit delivery assertions.
Evidence comment `issuecomment-7376185633`. Local pre-push: typecheck ✓, lint ✓, unit 98/98 ✓,
integration smoke-collected (no Docker in sandbox).

## Verification
~~~bash
npm run typecheck
npx vitest run tests/integration/booking-email.test.ts
~~~

## Implementation record (2026-12-03)

The remaining gap (confirm/reschedule/cancel never send; no booking-flow Mailpit test) is
implemented:

- `src/modules/booking/service.ts`: new best-effort `dispatchBookingLifecycleEmail` +
  `resolveBookingRecipient` helpers wired into `confirmBookingForOrder`
  (`booking_confirmed`), `rescheduleBooking` (`booking_rescheduled`), and `cancelBooking`
  (`booking_cancelled`). Send failures are warn-logged and never fail the committed state
  change (same posture as `jobs.ts` reminders and `PaymentService`'s order-confirmation
  email). The previously unused `sendBookingEmail` import is now live.
- Recipient resolution order: `bookings.customer_email/customer_name` → linked order
  `guest_email` → order user email → booking user email; skip-with-warn when no address is
  resolvable. (The checkout path never writes `bookings.customer_email`, so the order
  fallback is the primary production path.)
- `confirmBookingForOrder` now also persists the generated Jitsi `voiceOnlyUrl`, so
  reschedule/reminder notifications carry the same fallback link (the column already
  existed and `jobs.ts` already reads it).
- `src/modules/email/mailpit.ts`: `getMailpitMessages(limit?)` plus new
  `getMailpitMessage(id)` (single-message body; the list endpoint returns summaries only).
- `tests/integration/booking-email.test.ts` (new): drives the real service functions against
  the real DB + Mailpit (CI Gate 4); asserts delivered subject/recipient and body content
  (booking number + `meet.jit.si` link) for all three lifecycle events, plus the guest-email
  fallback and row-field-precedence branches. Fixtures clean up in `afterAll`.

Observations recorded, intentionally not addressed here (out of scope):

- `confirmBookingForOrder` still has **zero production callers** repo-wide — caller wiring
  belongs to ISS-102 (status: Verification), whose spec references this function.
- `cancelBooking` writes the reason into `customer_notes` but leaves the dedicated
  `cancelled_by` / `cancel_reason` columns unset.

## Audit & Evidence — 2026-12-03 (tracker reconciliation)

Status corrected Open → In progress. This issue is NOT fully stale: templates and the
reminder delivery path are real and wired, but the confirm/reschedule/cancel paths never
send. The `[x]` in the EPIC-010 checklist was premature and has been reverted with a note.

Environment: Arena sandbox (Linux, Node v22.22.3). No Docker — Static + Unit only; the
Mailpit integration level was NOT re-run here.

Commands executed:
- `npm run typecheck` → PASS
- `npm run test:unit` → PASS (21 files, 76 tests)
- `grep -c "console.log" src/modules/booking/email.ts` → `0`
- `grep -rn "sendBookingEmail" src/` → only call site: `src/modules/booking/jobs.ts:51`

Verified today:
- AC1: PASS — `src/modules/booking/email.ts` builds subject/body per notification type and
  dispatches through `emailService` (`src/modules/email/service`); zero `console.log` paths.
- Reminder path wired: `processUpcomingBookingReminders` (ISS-110 sweep) calls
  `sendBookingEmail` (jobs.ts:51).

Gaps blocking Done:
- AC2: `src/modules/booking/service.ts` imports `sendBookingEmail` (line 21) but has **no
  call sites** — `confirmBookingForOrder` (:184), `rescheduleBooking` (:209), and
  `cancelBooking` (:246) never dispatch. Booking-confirmed/rescheduled/cancelled emails are
  not sent. Scope item 3 was never completed.
- AC3: `tests/integration/email.test.ts` asserts Mailpit receipt for the generic
  transactional mail service only; no booking-flow test asserts a booking email carrying the
  booking number + Jitsi link for the confirm/reschedule/cancel paths.
- Full integration run outstanding (no Docker in this sandbox).

Remaining work:
1. Wire `sendBookingEmail` into the three service.ts flows (with failure isolation so email
   errors cannot roll back booking state changes — decide and document).
2. Add the booking-specific Mailpit integration test (`tests/integration/booking-email.test.ts`).
3. Run against Mailpit on a Docker-capable host and capture evidence per EVIDENCE-STANDARD.
