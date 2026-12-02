import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../../src/infrastructure/db/client";
import { jobs } from "../../src/infrastructure/db/schema";
import { jobService } from "../../src/modules/jobs/service";

describe("Integration: Durable PostgreSQL Background Jobs Queue", () => {
  const testQueue = `test_queue_${Date.now()}`;

  it("enqueues, locks with skip-locked, and completes a background job successfully", async () => {
    let workerExecuted = false;
    jobService.registerHandler(`${testQueue}:render_pdf`, async (payload) => {
      expect(payload["documentId"]).toBe("doc_123");
      workerExecuted = true;
      return { pagesRendered: 5 };
    });

    // 1. Enqueue
    const job = await jobService.enqueue(testQueue, "render_pdf", { documentId: "doc_123" });
    expect(job.id).toBeDefined();
    expect(job.status).toBe("pending");

    // 2. Process Next
    const processed = await jobService.processNext(testQueue);
    expect(processed).toBe(true);
    expect(workerExecuted).toBe(true);

    // 3. Verify Job completed in DB
    const finishedJob = await jobService.getJobById(job.id);
    expect(finishedJob?.status).toBe("completed");
    expect(finishedJob?.result).toEqual({ pagesRendered: 5 });
    expect(finishedJob?.lockedAt).toBeNull();
  });

  it("retries a failing job with backoff and marks failed when max attempts exceeded", async () => {
    const failQueue = `fail_queue_${Date.now()}`;
    jobService.registerHandler(`${failQueue}:flaky_task`, async () => {
      throw new Error("Simulated transient network timeout");
    });

    // Enqueue with maxAttempts = 2
    const job = await jobService.enqueue(
      failQueue,
      "flaky_task",
      { retry: true },
      { maxAttempts: 2 }
    );

    // First attempt: should fail and reschedule as pending with future scheduledAt
    await jobService.processNext(failQueue);
    const afterFirst = await jobService.getJobById(job.id);
    expect(afterFirst?.status).toBe("pending");
    expect(afterFirst?.attempts).toBe(1);
    expect(afterFirst?.lastError).toContain("Simulated transient network timeout");

    // Advance scheduledAt to past to simulate the exponential backoff window elapsing
    await db
      .update(jobs)
      .set({ scheduledAt: new Date(Date.now() - 1000) })
      .where(eq(jobs.id, job.id));

    // Second attempt: should acquire and fail terminally (since maxAttempts = 2)
    const retryingJob = await jobService.acquireNextJob(failQueue);
    expect(retryingJob).not.toBeNull();
    expect(retryingJob?.id).toBe(job.id);

    // Fail final attempt directly
    const terminalStatus = await jobService.failJob(job.id, "Second fatal error");
    expect(terminalStatus).toBe("failed");

    const terminalJob = await jobService.getJobById(job.id);
    expect(terminalJob?.status).toBe("failed");
    expect(terminalJob?.lastError).toBe("Second fatal error");
  });
});
