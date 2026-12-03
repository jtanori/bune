# Domain: Booking & Session Engine

Sources: `modules/booking/{slots,service,state-machine,jobs,email,jitsi}.ts`, `app/actions/booking.ts`,
`app/api/jobs/process/route.ts`, table definitions in `src/infrastructure/db/schema.ts`.

## Tables

- `collaborator_profiles`, `collaborator_availability(day_of_week, start_minutes, end_minutes, is_active)`,
  `availability_exceptions(starts_at, ends_at, type, reason)`
- `booking_configs(variant_id unique, duration_minutes, buffer_minutes, assignee_mode, collaborator_id,
  max_advance_days, min_lead_hours, reschedule_cutoff_hours)`
- `bookings(booking_number unique, order_id, order_item_id, variant_id, user_id, customer_email/name,
  collaborator_id, scheduled_start_at, scheduled_end_at, duration_minutes, status, meeting_provider,
  meeting_room_name, meeting_url, voice_only_url, notes, reminder_24h_sent_at, reminder_1h_sent_at)`

## Slot generation (`slots.ts`)

Weekly recurrence per collaborator (`dayOfWeek`, `startMinutes`, `endMinutes`), subtracts
`availability_exceptions` windows, skips collisions with existing bookings (`scheduledStartAt/EndAt`),
and honours duration/buffer.

## Reservation and lifecycle

- `reserveSlotForCheckout` inserts a `pending` booking holding the slot; a sweep cancels `pending` rows older
  than 15 minutes (`processExpiredPendingBookings`, called from `/api/jobs/process`).
- Reminders: `processUpcomingBookingReminders` sweeps confirmed bookings entering the 24h and 1h windows,
  stamped via `reminder_24h_sent_at` / `reminder_1h_sent_at` (idempotent). Bookings created inside the 1h
  window receive only the 1h reminder.
- State machine: 24h customer-cancellation cutoff and 10-minute collaborator no-show grace
  (`state-machine.ts`, unit-tested).
- Meetings: `jitsi.ts` builds `cs-<sanitized-booking>-<8hex>` rooms, with a voice-only URL carrying
  `startWithVideoMuted=true` and `startAudioOnly=true`.
- Notifications: `booking/email.ts` sends via `emailService.send` (Mailpit locally).

## Scheduling requirement

No in-process scheduler. An external cron must call `POST /api/jobs/process` with
`Authorization: Bearer $CRON_SECRET`; production fails closed (503) when `CRON_SECRET` is unset.
See `docs/guides/BACKGROUND-JOBS.md`.

## Tests

`tests/unit/booking-slots.test.ts` (2), `tests/unit/booking-state-machine.test.ts` (3),
`tests/unit/jitsi.test.ts` (3), `tests/integration/booking-engine.test.ts` (1),
`tests/integration/booking-expiry.test.ts` (1), `tests/integration/booking-reminders.test.ts` (1),
`tests/unit/booking-email` is covered via Mailpit in integration.
