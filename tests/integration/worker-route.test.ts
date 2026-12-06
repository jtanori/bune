import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as processJobsRoute } from "@/app/api/jobs/process/route";
import { db } from "@/infrastructure/db/client";
import { enableGeneratedDeliverables, resetSettings } from "../helpers/settings-fixture";
import { users, orders, orderItems } from "@/infrastructure/db/schema";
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

describe("Integration: POST /api/jobs/process Worker Cron Route", () => {
  const uniqueId = `${Date.now()}-cron`;
  let testUserId: string;
  let testOrderId: string;
  const testOrderNumber = `ORD-CRON-${uniqueId}`;

  beforeAll(async () => {
    // ISS-182: enable the module the way an operator would, now that the flag
    // is an admin setting rather than an implicit key check.
    vi.stubEnv("LLM_API_KEY", "sk-test-iss182");
    await enableGeneratedDeliverables();
    const [user] = await db
      .insert(users)
      .values({
        email: `cron-user-${uniqueId}@example.com`,
        passwordHash: "dummy",
        role: "customer",
      })
      .returning({ id: users.id });
    testUserId = user!.id;

    const [order] = await db
      .insert(orders)
      .values({
        orderNumber: testOrderNumber,
        userId: testUserId,
        status: "paid",
        subtotalInCents: 5000,
        taxInCents: 800,
        shippingInCents: 0,
        totalInCents: 5800,
        currency: "USD",
      })
      .returning({ id: orders.id });
    testOrderId = order!.id;

    await db.insert(orderItems).values({
      orderId: testOrderId,
      productTitle: "Automated Cron Deliverable Guide",
      variantName: "Digital",
      sku: `SKU-CRON-${uniqueId}`,
      unitPriceInCents: 5000,
      quantity: 1,
      totalPriceInCents: 5000,
    });
  });

  it("drains the deliverables queue via HTTP POST and generates S3 deliverable", async () => {
    const jobId = await aiDeliverablesService.enqueueGenerationJob({
      orderId: testOrderId,
      orderNumber: testOrderNumber,
      customerName: "Ada Lovelace",
      productTitle: "Automated Cron Deliverable Guide",
      productSku: `SKU-CRON-${uniqueId}`,
      targetLanguage: "en",
      userId: testUserId,
    });

    expect(jobId).toBeDefined();

    const req = new NextRequest("http://localhost:3000/api/jobs/process?queue=deliverables&limit=10", {
      method: "POST",
    });

    const res = await processJobsRoute(req);
    expect(res.status).toBe(200);

    const body = (await res.json()) as {
      status: string;
      results: Array<{ queue: string; processedCount: number; completedIds: string[] }>;
    };

    expect(body.status).toBe("ok");
    expect(body.results[0]?.queue).toBe("deliverables");
    expect(body.results[0]?.processedCount).toBeGreaterThanOrEqual(1);

    const orderDeliverables = await aiDeliverablesService.getOrderDeliverablesWithUrls(testOrderId);
    expect(orderDeliverables.length).toBe(1);
    expect(orderDeliverables[0]?.downloadUrl).toContain(testOrderNumber);
  });
  afterAll(async () => {
    // Restore safe-default-off for any suite that runs after this one.
    await resetSettings();
    vi.unstubAllEnvs();
  });

});
