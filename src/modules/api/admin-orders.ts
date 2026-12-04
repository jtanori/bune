import { and, desc, eq, ilike, or, type SQL } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { orderAddresses, orders, payments } from "@/infrastructure/db/schema";
import { orderService } from "@/modules/orders/service";
import { collaboratorService } from "@/modules/collaborators/service";

export interface AdminOrderListOptions {
  search?: string;
  status?: string;
  limit?: number;
  offset?: number;
}

export function listOrdersForAdmin(options: AdminOrderListOptions = {}) {
  const conditions: SQL[] = [];

  if (options.status) {
    conditions.push(eq(orders.status, options.status));
  }
  if (options.search) {
    // Escape LIKE metacharacters so a search for "%" or "_" matches literally
    // (Postgres LIKE treats backslash as the default escape character).
    const escaped = options.search.trim().replace(/[\\%_]/g, (char) => `\\${char}`);
    const term = `%${escaped}%`;
    conditions.push(or(ilike(orders.orderNumber, term), ilike(orders.guestEmail, term))!);
  }

  return db
    .select()
    .from(orders)
    .where(and(...conditions))
    .orderBy(desc(orders.createdAt))
    .limit(Math.min(Math.max(options.limit ?? 50, 1), 200))
    .offset(Math.max(options.offset ?? 0, 0));
}

export function getOrderForAdmin(orderNumber: string) {
  return orderService.getOrderByNumber(orderNumber);
}

/**
 * Collaborator-scoped detail: the operational summary already excludes every
 * monetary field, and this adds only the address/payment-status context that
 * operations needs — never payment amounts or provider payloads.
 */
export async function getAssignedOrderDetailForCollaborator(
  collaboratorId: string,
  orderNumber: string,
) {
  const summaries = await collaboratorService.getAssignedOrdersForCollaborator(collaboratorId);
  const summary = summaries.find((order) => order.orderNumber === orderNumber);
  if (!summary) return null;

  const [addresses, paymentRows] = await Promise.all([
    db.select().from(orderAddresses).where(eq(orderAddresses.orderId, summary.id)),
    db
      .select({
        provider: payments.provider,
        status: payments.status,
        currency: payments.currency,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(eq(payments.orderId, summary.id)),
  ]);

  return { summary, addresses, payments: paymentRows };
}

export async function updateAdminOrderStatus(
  orderNumber: string,
  status: "paid" | "processing" | "shipped" | "delivered" | "cancelled" | "refunded",
) {
  const order = await orderService.getOrderByNumber(orderNumber);
  if (!order) return null;
  return orderService.updateOrderStatus(order.id, status);
}
