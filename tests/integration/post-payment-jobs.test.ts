import { describe, it, expect, beforeAll } from "vitest";
import { db } from "@/infrastructure/db/client";
import { users, orders, orderItems, jobs } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { onOrderPaid } from "@/modules/orders/hooks";

describe("Integration: Post-Payment Automatic Job Enqueuing", () => {
  const uniqueId = `${Date.now()}-pp`;
  let testUserId: string;
  let testOrderId: string;

  beforeAll(async () => {
    const [user] = await db
      .insert(users)
      .values({
        email: `pp-customer-${uniqueId}@example.com`,
        passwordHash: "dummy",
        role: "customer",
      })
      .returning({ id: users.id });
    testUserId = user!.id;

    const [order] = await db
      .insert(orders)
      .values({
        orderNumber: `ORD-PP-${uniqueId}`,
        userId: testUserId,
        status: "paid",
        subtotalInCents: 8000,
        taxInCents: 1280,
        shippingInCents: 0,
        totalInCents: 9280,
        currency: "USD",
      })
      .returning({ id: orders.id });
    testOrderId = order!.id;

    await db.insert(orderItems).values({
      orderId: testOrderId,
      productTitle: "Post-Payment Digital Guide",
      variantName: "Full Edition",
      sku: `SKU-PP-${uniqueId}`,
      unitPriceInCents: 8000,
      quantity: 1,
      totalPriceInCents: 8000,
    });
  });

  it("enqueues order confirmation email and AI deliverable jobs upon order payment", async () => {
    const result = await onOrderPaid(testOrderId);

    expect(result.notificationJobId).toBeDefined();
    expect(result.deliverableJobIds.length).toBe(1);

    // Verify notification job exists in notifications queue
    const notifJobs = await db
      .select()
      .from(jobs)
      .where(eq(jobs.id, result.notificationJobId));
    expect(notifJobs.length).toBe(1);
    expect(notifJobs[0]?.queue).toBe("notifications");

    // Verify deliverable job exists in deliverables queue
    const delivJobs = await db
      .select()
      .from(jobs)
      .where(eq(jobs.id, result.deliverableJobIds[0]!));
    expect(delivJobs.length).toBe(1);
    expect(delivJobs[0]?.queue).toBe("deliverables");
    expect(delivJobs[0]?.status).toBe("pending");
  });
});
