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

- `0021_booking_valid_time_range.sql` is a **contract migration**: it requires a positive scheduled window and prevents half-open time-range overlaps for `pending` / `confirmed` bookings assigned to the same collaborator. Adjacent sessions are allowed; completed/cancelled sessions do not occupy the exclusion range. Its deployment is gated from automatic expand releases because legacy builds do not translate the new database refusal to the booking-conflict response. Deploy compatible application code first, then apply 0021 in the approved maintenance window; do not roll back to a build that cannot translate the named constraint violation.
- Availability generation is bounded by the exact requested UTC window, including the requested UTC date when revalidating a slot around midnight. Reservation rejects a duration that differs from the variant's configured duration before loading availability, resolves explicit collaborator IDs to their canonical database value, and revalidates explicit and automatic assignments alike.
- `reserveSlotForCheckout` inserts a `pending` booking holding the slot; a sweep cancels `pending` rows older
  than 15 minutes (`processExpiredPendingBookings`, called from `/api/jobs/process`).
- Reminders: `processUpcomingBookingReminders` sweeps confirmed bookings entering the 24h and 1h windows,
  stamped via `reminder_24h_sent_at` / `reminder_1h_sent_at` (idempotent). Bookings created inside the 1h
  window receive only the 1h reminder.
- State machine: 24h customer-cancellation cutoff and 10-minute collaborator no-show grace
  (`state-machine.ts`, unit-tested).
- Meetings: `jitsi.ts` builds `cs-<sanitized-booking>-<8hex>` rooms, with a voice-only URL carrying
  `startWithVideoMuted=true` and `startAudioOnly=true`.
- Notifications: `booking/email.ts` formats and sends via `emailService.send` (Mailpit locally,
  Resend in production). Lifecycle dispatch (ISS-103): `confirmBookingForOrder` /
  `rescheduleBooking` / `cancelBooking` in `service.ts` send `booking_confirmed` /
  `booking_rescheduled` / `booking_cancelled` best-effort — a send failure is warn-logged and
  never fails the committed state change (same posture as the reminder job). Recipient
  resolution: booking row fields → linked order guest email → order/booking user email.
  Confirming persists the Jitsi `voiceOnlyUrl` so later notifications carry the same links.
  Reminders are still dispatched by `jobs.ts` (cron).

## Per-user booking preference (ISS-216)

The existing `collaborator_profiles.is_accepting_bookings` column is the per-user
booking preference; it defaults to true and is not a global store switch.

- **Off:** the user's **My Sessions** and **My Calendar** links are hidden and
  those routes redirect to `/admin`; the collaborator dashboard hides its My
  Sessions, My Calendar, and Accepting bookings cards. The user is excluded from
  the availability query and from explicit `collaboratorId` reservations. The
  staff **Sessions** screen, the admin dashboard KPIs, and owner governance are
  unchanged for admins.
- **On:** the surfaces return. Existing bookings are preserved; cancel and
  reschedule remain available so a customer can wind down.
- **Toggle:** My Profile hosts the always-reachable checkbox (My Calendar also
  has one). A presence marker distinguishes an unchecked box (turn off) from an
  omitted control (preserve the stored value). The label/help state the
  availability effect.
- **Public booking:** `/api/v1/booking/slots` reflects the remaining available
  collaborators; it returns no slots when nobody is available. An explicit
  collaborator who is off is rejected, never silently reassigned.

## Headless API (ADR-031)

`GET /api/v1/booking/slots` and `POST /api/v1/booking/reserve` expose the same slot engine and
15-minute pending hold. Reservation requires a Bearer/cookie session and uses the existing
`reserveSlotForCheckout`; account cancellation/reschedule routes verify booking ownership before
calling the state machine. No new booking tables or lifecycle rules were added.

## Scheduling requirement

No in-process scheduler. An external cron must call `POST /api/jobs/process` with
`Authorization: Bearer $CRON_SECRET`; production fails closed (503) when `CRON_SECRET` is unset.
See `docs/guides/BACKGROUND-JOBS.md`.

## Tests

`tests/unit/booking-slots.test.ts` (2), `tests/unit/booking-state-machine.test.ts` (3),
`tests/unit/jitsi.test.ts` (3), `tests/integration/booking-engine.test.ts` (1),
`tests/integration/booking-expiry.test.ts` (1), `tests/integration/booking-reminders.test.ts` (1),
`tests/integration/booking-email.test.ts` (2 — Mailpit delivery for confirm/reschedule/cancel +
recipient precedence, ISS-103).

## Admin query windows (ISS-203)

The collaborator service's `getCollaboratorSessions` optional window preserves
existing callers: omitted `limit` is 2,147,483,647 and omitted `offset` is 0.
It orders scheduledStartAt then ID descending and retains collaborator scope.
The admin sessions route instead sorts scheduledStartAt ascending for upcoming
and descending otherwise, with ID ascending as the unique tie-breaker. Admin browse routes request 26 rows (25 plus lookahead)
and apply offsets server-side, preserving filters and deterministic ID tie-breakers.
This is not a new scheduling or lifecycle rule. Weekly availability is a complete
seven-day editor, not a paginated browse list; never page away editable weekdays.

Booking actions return fixed messages for unexpected errors and typed public messages for expected failures; provider/database exception text is not returned.
