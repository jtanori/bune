# Background Jobs & Scheduled Maintenance

`/api/jobs/process` drains durable queues and runs booking maintenance:

1. `processExpiredPendingBookings()` — cancels `pending` bookings older than 15 minutes.
2. `processUpcomingBookingReminders()` — sends 24h and 1h reminders once, stamped via
   `bookings.reminder_24h_sent_at` / `reminder_1h_sent_at`.
3. `executeDueAccountDeletions()` — the safety net for account-deletion requests whose 30-day
   grace period elapsed. The executor is idempotent and reclaims a stuck `executing` row after an
   hour.
4. Enqueues one daily `maintenance` / `retention.purge` job (dry-run unless
   `RETENTION_MODE=enforce`).
5. Drains registered worker queues (`deliverables`, `privacy`, `maintenance`).

The `privacy` queue runs the delayed `account_deletion_execute` job. The sweep in step 3 exists
because a lost job must not leave a subject's deletion request stranded after the grace period.
The `maintenance` queue runs the retention pass; its per-table due/applied/skipped counts land in the
job result.

## Handler registration

`src/modules/jobs/worker.ts` is deliberately feature-agnostic (ADR-025): it holds the queue
mechanics and imports no optional module. Feature handlers register in
`src/modules/jobs/register-handlers.ts`, which the runtime entrypoints (`/api/jobs/process` and the
admin drain action) import for that side effect. Add a new queue by registering its handler there.

## Terminal failures

A handler marks an error as non-retryable by throwing `TerminalJobError`
(`src/modules/jobs/types.ts`) or any error carrying `terminal = true`. `failJob` then moves the job
straight to `failed` with the message in `last_error` instead of scheduling another attempt. The
`deliverables` handler uses this for the ISS-157 `skipped_budget` refusal, so a restricted
generation is never retried into a spend it was denied.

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

New job failures persist only fixed public failure codes; budget refusals retain the `skipped_budget` prefix for the retry guard. Historical rows are not rewritten.
