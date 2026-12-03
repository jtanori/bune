# ISS-102: Schedule & wire booking lifecycle background jobs (slot expiry & reminders)

- **Status**: Verification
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
- [ ] A `pending` booking older than 15 minutes is automatically transitioned to `cancelled` when the job worker / `/api/jobs/process` runs. (Implementation + integration test exist; re-run pending — see audit note.)
- [ ] Once expired, the time slot becomes available again in `getAvailableSlotsForVariant`. (GAP: not asserted by any integration test — see audit note.)
- [x] Confirming a booking enqueues reminder job rows in the `jobs` table. (SUPERSEDED by ISS-110's sweep design — see audit note; criterion retained verbatim, not silently rewritten.)
- [ ] Integration tests in `tests/integration/booking-jobs.test.ts` pass against live PostgreSQL. (Delivered as `booking-expiry.test.ts` + `booking-reminders.test.ts`; not re-runnable in sandbox — see audit note.)

## Verification
~~~bash
npm run typecheck
npx vitest run tests/integration/booking-jobs.test.ts
~~~

## Audit & Evidence — 2026-12-03 (tracker reconciliation)

Status corrected Open → Verification. The original scope was implemented in a superseded
form: the queue-handler design was replaced by ISS-110's (Done) sweep design.
`/api/jobs/process` invokes `processExpiredPendingBookings()` and
`processUpcomingBookingReminders()` directly (src/app/api/jobs/process/route.ts:22-23);
the jobs worker registers only the `"deliverables"` handler (src/modules/jobs/worker.ts:99)
and reminder job rows are no longer enqueued. Per ISSUE-STANDARD §2, AC-3 is recorded as
superseded rather than silently dropped.

Environment: Arena sandbox (Linux). No Docker — integration tests NOT re-runnable here
(recorded as SKIPPED, not PASS).

Commands executed:
- `npm run typecheck` → PASS
- `grep -n` over `src/modules/jobs/worker.ts`, `src/app/api/jobs/process/route.ts`,
  `src/modules/booking/jobs.ts`, `tests/integration/booking-expiry.test.ts`,
  `tests/integration/booking-reminders.test.ts` (static inspection)

Results:
- AC1: implementation present (`processExpiredPendingBookings` wired into the route);
  `tests/integration/booking-expiry.test.ts:39-48` asserts pending>15min → `cancelled`.
  Execution evidence: PENDING (needs live PostgreSQL).
- AC2: GAP — no integration test asserts slot re-availability via
  `getAvailableSlotsForVariant`. The slot logic excludes non-pending/confirmed bookings
  (src/modules/booking/slots.ts:67), but that is untested at integration level.
- AC3: SUPERSEDED by ISS-110 (sweep with `reminder_24h_sent_at`/`reminder_1h_sent_at`
  stamps; `tests/integration/booking-reminders.test.ts` asserts stamps + idempotency).
- AC4: tests delivered under different filenames (`booking-expiry`, `booking-reminders`,
  `jobs`); not re-runnable in this sandbox.

Remaining work (blocks Done):
1. Add an AC-2 assertion (expired pending booking's slot returns to
   `getAvailableSlotsForVariant`) — extend `booking-expiry.test.ts`.
2. Run the booking jobs suites against live PostgreSQL on a Docker-capable host and
   capture evidence per EVIDENCE-STANDARD.
