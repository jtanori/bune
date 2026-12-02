# ISS-110: Booking reminders + scheduler deployment

- **Status**: Done
- **Epic**: `EPIC-010`
- **Priority**: P1
- **Subsystem**: `src/modules/booking/jobs.ts`, `/api/jobs/process`, `bookings` schema

## Scope

1. Implement `processUpcomingBookingReminders()` as a sweep with idempotency stamps
   (`reminder_24h_sent_at`, `reminder_1h_sent_at`) via drizzle migration.
2. Edge case: bookings created <1h before start receive only the 1h reminder.
3. Require `Authorization: Bearer $CRON_SECRET`; fail closed (503) in production when unset.
4. Document the external scheduler requirement (no in-process setInterval).

## Acceptance Criteria

- [x] Migration 0002 adds both nullable timestamp columns.
- [x] Confirmed bookings get 24h and 1h reminders exactly once.
- [x] Sub-1h bookings never receive a 24h reminder.
- [x] Integration test asserts stamps and idempotent re-runs.
- [x] `docs/guides/BACKGROUND-JOBS.md` documents cron cadence, auth and hosting options.
