import { db, Database } from "@/infrastructure/db/client";
import { orders, orderItems, users } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { jobService, JobService } from "@/modules/jobs/service";

export interface OnOrderPaidConfig {
  db?: Database;
  jobService?: JobService;
}

export interface OnOrderPaidResult {
  notificationJobId: string;
  deliverableJobIds: string[];
}

/**
 * Called when an order transitions to "paid".
 * Enqueues background jobs for order confirmation email and AI deliverable generation.
 */
export async function onOrderPaid(
  orderId: string,
  config: OnOrderPaidConfig = {}
): Promise<OnOrderPaidResult> {
  const dbInstance = config.db || db;
  const jobs = config.jobService || jobService;

  // 1. Load order with items and customer
  const [order] = await dbInstance
    .select()
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);

  if (!order) {
    throw new Error(`Order ${orderId} not found for post-payment processing`);
  }

  const items = await dbInstance
    .select()
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));

  // 2. Enqueue order confirmation email notification
  const notificationJob = await jobs.enqueue("notifications", "order_confirmation_email", {
    orderId: order.id,
    orderNumber: order.orderNumber,
    userId: order.userId,
  });

  // 3. Enqueue AI deliverable generation for each purchased item
  const deliverableJobIds: string[] = [];
  for (const item of items) {
    const deliverableJob = await jobs.enqueue("deliverables", "ai_deliverable_generate", {
      orderId: order.id,
      orderNumber: order.orderNumber,
      customerName: order.userId ? "Valued Customer" : "Guest Customer",
      productTitle: item.productTitle,
      productSku: item.sku,
      targetLanguage: "en",
      userId: order.userId || undefined,
    });
    deliverableJobIds.push(deliverableJob.id);
  }

  return {
    notificationJobId: notificationJob.id,
    deliverableJobIds,
  };
}
