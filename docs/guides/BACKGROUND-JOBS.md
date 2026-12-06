# Background Jobs & Scheduled Maintenance

`/api/jobs/process` drains durable queues and runs booking maintenance:

1. `processExpiredPendingBookings()` — cancels `pending` bookings older than 15 minutes.
2. `processUpcomingBookingReminders()` — sends 24h and 1h reminders once, stamped via
   `bookings.reminder_24h_sent_at` / `reminder_1h_sent_at`.
3. Drains registered worker queues (`deliverables`).

## Security

The endpoint requires `Authorization: Bearer $CRON_SECRET` when `CRON_SECRET` is set, and
**fails closed (HTTP 503) in production when it is not set**. Always configure it:

```bash
CRON_SECRET=<long-random-value>
```

## Scheduling (deployment requirement)

There is intentionally **no in-process `setInterval`** — it does not survive serverless
scale-to-zero and duplicates across instances. Schedule an external trigger:

- **Vercel Pro**: `vercel.json` cron, e.g. `{ "crons": [{ "path": "/api/jobs/process", "schedule": "* * * * *" }] }`
- **Free tiers**: external pinger (cron-job.org, Upstash QStash) every 1–5 minutes.

Cadence trade-off: at a 5-minute cadence, expired slots are released within ~20 minutes rather
than 15; reminder windows may also fire up to 5 minutes late. Document the chosen cadence.

Avoid GitHub Actions as a per-minute scheduler on private repositories — billed minutes add up.
