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
