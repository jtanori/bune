import { NextRequest, NextResponse } from "next/server";
import { defaultWorker } from "@/modules/jobs/worker";
import "@/modules/jobs/register-handlers";
import {
  processExpiredPendingBookings,
  processUpcomingBookingReminders,
} from "@/modules/booking/jobs";
import { executeDueAccountDeletions } from "@/modules/privacy/deletion";
import { enqueueDailyRetentionJob } from "@/modules/privacy/retention";

export const dynamic = "force-dynamic";

function noStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store");
  return response;
}

async function handleWorkerRequest(request: NextRequest): Promise<NextResponse> {
  try {
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
      if (process.env.NODE_ENV === "production") {
        return noStore(
          NextResponse.json(
            {
              error: "CRON_SECRET is not configured; worker endpoint is disabled in production",
            },
            { status: 503 },
          ),
        );
      }
    } else if (request.headers.get("authorization") !== `Bearer ${cronSecret}`) {
      return noStore(
        NextResponse.json({ error: "Unauthorized worker invocation" }, { status: 401 }),
      );
    }

    // Maintenance sweep: release pending booking slots older than 15 minutes and
    // dispatch upcoming-session reminders before draining worker queues.
    const expiredBookings = await processExpiredPendingBookings();
    const reminders = await processUpcomingBookingReminders();
    // Safety net for the delayed deletion job: execute any request whose grace
    // period elapsed. The executor is idempotent.
    const accountDeletions = await executeDueAccountDeletions();
    // One maintenance job per UTC day (dry-run unless RETENTION_MODE=enforce).
    const retentionEnqueued = await enqueueDailyRetentionJob();

    const url = new URL(request.url);
    const queueParam = url.searchParams.get("queue");
    const limitParam = parseInt(url.searchParams.get("limit") || "10", 10);
    const maxJobs = Number.isNaN(limitParam) ? 10 : Math.min(Math.max(1, limitParam), 50);

    if (queueParam) {
      const result = await defaultWorker.drainQueue(queueParam, maxJobs);
      return noStore(
        NextResponse.json({
          status: "ok",
          maintenance: { expiredBookings, reminders, accountDeletions, retentionEnqueued },
          results: [result],
        }),
      );
    }

    const results = await defaultWorker.drainAllQueues(maxJobs);
    return noStore(
      NextResponse.json({
        status: "ok",
        maintenance: { expiredBookings, reminders, accountDeletions, retentionEnqueued },
        results,
      }),
    );
  } catch {
    return noStore(NextResponse.json({ status: "error", error: "Worker failed" }, { status: 500 }));
  }
}

// Vercel Cron sends GET; external pingers may use either verb. Both share the
// same CRON_SECRET check and no-store response (ISS-128 §G.6).
export const GET = handleWorkerRequest;
export const POST = handleWorkerRequest;
