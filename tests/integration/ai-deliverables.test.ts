import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { db } from "@/infrastructure/db/client";
import { enableGeneratedDeliverables, resetSettings } from "../helpers/settings-fixture";
import { users, orders, orderItems, jobs, deliverables } from "@/infrastructure/db/schema";
import { aiDeliverablesService } from "@/modules/ai-deliverables/service";
// ISS-182: settings are read through `unstable_cache`, which needs a Next
// request store; passthrough so the real database path runs under Vitest.
vi.mock("next/cache", () => ({
  unstable_cache:
    <T extends (...args: never[]) => unknown>(fn: T) =>
    (...args: Parameters<T>) =>
      fn(...args),
  revalidateTag: () => {},
  revalidatePath: () => {},
}));
import { jobService } from "@/modules/jobs/service";
import { storageService } from "@/modules/storage/service";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";

describe("AI Deliverables Integration & Async Workflow", () => {
  const testOrderNumber = `ORD-AI-${Date.now()}`;
  let testUserId: string;
  let testOrderId: string;

  beforeAll(async () => {
    // 1. Purge stale jobs in the deliverables queue to prevent test cross-talk
    // ISS-182: enable the module the way an operator would, now that the flag
    // is an admin setting rather than an implicit key check.
    vi.stubEnv("LLM_API_KEY", "sk-test-iss182");
    await enableGeneratedDeliverables();
    await db.delete(jobs).where(eq(jobs.queue, "deliverables"));

    // 2. Create isolated user
    const [user] = await db
      .insert(users)
      .values({
        email: `ai-test-${Date.now()}@example.com`,
        passwordHash: "hash_placeholder",
        role: "customer",
      })
      .returning();
    testUserId = user!.id;

    // 3. Create isolated order
    const [order] = await db
      .insert(orders)
      .values({
        orderNumber: testOrderNumber,
        userId: testUserId,
        status: "paid",
        currency: "USD",
        subtotalInCents: 4900,
        taxInCents: 0,
        shippingInCents: 0,
        totalInCents: 4900,
        idempotencyKey: `idemp_${randomUUID()}`,
      })
      .returning();
    testOrderId = order!.id;

    // 4. Create isolated order item
    await db.insert(orderItems).values({
      orderId: testOrderId,
      productTitle: "AI Architecture Blueprint",
      variantName: "Digital Edition",
      sku: "AI-ARCH-DIGITAL",
      quantity: 1,
      unitPriceInCents: 4900,
      totalPriceInCents: 4900,
    });
  });

  afterAll(async () => {
    // Clean up created test entities
    if (testOrderId) {
      await db.delete(deliverables).where(eq(deliverables.orderId, testOrderId));
      await db.delete(orderItems).where(eq(orderItems.orderId, testOrderId));
      await db.delete(orders).where(eq(orders.id, testOrderId));
    }
    if (testUserId) {
      await db.delete(users).where(eq(users.id, testUserId));
    }
    await db.delete(jobs).where(eq(jobs.queue, "deliverables"));
  });

  it("executes the complete async AI deliverable workflow from job queue to MinIO storage", async () => {
    // A. Enqueue AI Deliverable Job
    const jobId = await aiDeliverablesService.enqueueGenerationJob({
      orderId: testOrderId,
      orderNumber: testOrderNumber,
      customerName: "Dr. Grace Hopper",
      productTitle: "AI Architecture Blueprint",
      productSku: "AI-ARCH-DIGITAL",
      targetLanguage: "en",
      userId: testUserId,
    });

    expect(jobId).toBeDefined();

    // B. Acquire next job with row locking
    const acquiredJob = await jobService.acquireNextJob("deliverables");
    expect(acquiredJob).not.toBeNull();
    expect(acquiredJob?.id).toBe(jobId);
    expect(acquiredJob?.queue).toBe("deliverables");

    // C. Process job via AI deliverables service
    const { deliverableId, storagePath, skipped } = await aiDeliverablesService.processGenerationJob(
      acquiredJob!.payload,
      { jobId: acquiredJob!.id }
    );
    expect(skipped).toBe(false);
    expect(deliverableId).toBeTruthy();
    expect(storagePath).toContain(testOrderNumber);

    // D. Mark job as complete
    await jobService.completeJob(acquiredJob!.id);

    // E. Verify file preservation in MinIO object storage
    const objectInfo = await storageService.getObjectInfo(storagePath!);
    expect(objectInfo).not.toBeNull();
    expect(objectInfo?.contentType).toBe("application/pdf");
    expect(objectInfo?.contentLength).toBeGreaterThan(0);

    // F. Verify signed download URL generation
    const downloadUrl = await storageService.getSignedDownloadUrl(storagePath!, 300);
    expect(downloadUrl).toContain(storagePath!);

    // G. Verify persistence in deliverables database table
    const [savedDeliverable] = await db
      .select()
      .from(deliverables)
      .where(eq(deliverables.id, deliverableId!))
      .limit(1);

    expect(savedDeliverable).toBeDefined();
    expect(savedDeliverable!.orderId).toBe(testOrderId);
    expect(savedDeliverable!.storagePath).toBe(storagePath);
    expect(savedDeliverable!.contentType).toBe("application/pdf");
  });
  afterAll(async () => {
    // Restore safe-default-off for any suite that runs after this one.
    await resetSettings();
    vi.unstubAllEnvs();
  });

});
