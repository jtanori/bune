import { NextRequest, NextResponse } from "next/server";
import { defaultWorker } from "@/modules/jobs/worker";

export async function POST(request: NextRequest) {
  try {
    const ExpectedSecret = process.env.CRON_SECRET;
    if (ExpectedSecret) {
      const authHeader = request.headers.get("authorization");
      if (authHeader !== `Bearer ${ExpectedSecret}`) {
        return NextResponse.json({ error: "Unauthorized worker invocation" }, { status: 401 });
      }
    }

    const url = new URL(request.url);
    const queueParam = url.searchParams.get("queue");
    const limitParam = parseInt(url.searchParams.get("limit") || "10", 10);
    const maxJobs = Number.isNaN(limitParam) ? 10 : Math.min(Math.max(1, limitParam), 50);

    if (queueParam) {
      const result = await defaultWorker.drainQueue(queueParam, maxJobs);
      return NextResponse.json({
        status: "ok",
        results: [result],
      });
    }

    const results = await defaultWorker.drainAllQueues(maxJobs);
    return NextResponse.json({
      status: "ok",
      results,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown worker error";
    return NextResponse.json({ status: "error", error: message }, { status: 500 });
  }
}
