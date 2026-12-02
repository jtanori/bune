import { eq } from "drizzle-orm";
import { db, DrizzleTx } from "../../infrastructure/db/client";
import {
  orders,
  orderItems,
  orderAddresses,
} from "../../infrastructure/db/schema";
import { cartService } from "../cart/service";
import { inventoryService } from "../inventory/service";
import { calculateOrderTotals } from "../pricing/calculator";
import { CurrencyCode } from "../pricing/types";
import { CheckoutInput, CheckoutInputSchema, OrderStatus } from "./types";

export class OrderService {
  /**
   * Generates a human-friendly unique order number (e.g. ORD-TIMESTAMP-RANDOM).
   */
  private generateOrderNumber(): string {
    const timestamp = Date.now().toString(36).toUpperCase();
    const randomSuffix = Math.random().toString(36).substring(2, 6).toUpperCase();
    return `ORD-${timestamp}-${randomSuffix}`;
  }

  /**
   * Atomically executes checkout with concurrency-safe inventory holds,
   * price verification, address recording, and item point-in-time snapshots.
   */
  async checkout(rawInput: CheckoutInput) {
    const input = CheckoutInputSchema.parse(rawInput);

    if (!input.userId && !input.guestEmail) {
      throw new Error("Checkout requires either an authenticated userId or a guestEmail.");
    }

    // 1. Check idempotency: if an order with this key already exists, return it directly
    const [existingOrder] = await db
      .select()
      .from(orders)
      .where(eq(orders.idempotencyKey, input.idempotencyKey))
      .limit(1);

    if (existingOrder) {
      const existing = await this.getOrderById(existingOrder.id);
      if (!existing) throw new Error("Existing idempotent order could not be loaded.");
      return existing;
    }

    // 2. Load and verify active cart
    const cart = await cartService.getCart(input.cartId);
    if (!cart || cart.items.length === 0) {
      throw new Error("Cart is empty or not found.");
    }

    // 3. Execute atomic transaction
    return db.transaction(async (tx) => {
      // 3a. Reserve inventory with row locks
      await inventoryService.reserveStock(
        cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        tx
      );

      // 3b. Calculate server-authoritative totals
      const totals = calculateOrderTotals({
        items: cart.items.map((i) => ({
          unitPriceInCents: i.unitPriceInCents,
          quantity: i.quantity,
        })),
        shippingInCents: input.shippingInCents,
        taxRateBps: input.taxRateBps,
        currency: cart.currency as CurrencyCode,
      });

      // 3c. Create order record
      const orderNumber = this.generateOrderNumber();
      const [order] = await tx
        .insert(orders)
        .values({
          orderNumber,
          userId: input.userId,
          guestEmail: input.guestEmail,
          status: "pending_payment",
          currency: totals.currency,
          subtotalInCents: totals.subtotalInCents,
          taxInCents: totals.taxInCents,
          shippingInCents: totals.shippingInCents,
          totalInCents: totals.totalInCents,
          idempotencyKey: input.idempotencyKey,
        })
        .returning();

      if (!order) throw new Error("Failed to create order record");

      // 3d. Snapshot order line items immutably
      for (const item of cart.items) {
        await tx.insert(orderItems).values({
          orderId: order.id,
          variantId: item.variantId,
          productTitle: item.productTitle,
          variantName: item.variantName,
          sku: item.sku,
          unitPriceInCents: item.unitPriceInCents,
          quantity: item.quantity,
          totalPriceInCents: item.totalPriceInCents,
        });
      }

      // 3e. Snapshot shipping and billing addresses
      await tx.insert(orderAddresses).values([
        {
          orderId: order.id,
          type: "shipping",
          fullName: input.shippingAddress.fullName,
          line1: input.shippingAddress.line1,
          line2: input.shippingAddress.line2,
          city: input.shippingAddress.city,
          state: input.shippingAddress.state,
          postalCode: input.shippingAddress.postalCode,
          country: input.shippingAddress.country,
        },
        {
          orderId: order.id,
          type: "billing",
          fullName: input.billingAddress.fullName,
          line1: input.billingAddress.line1,
          line2: input.billingAddress.line2,
          city: input.billingAddress.city,
          state: input.billingAddress.state,
          postalCode: input.billingAddress.postalCode,
          country: input.billingAddress.country,
        },
      ]);

      // 3f. Clear shopping cart
      await cartService.clearCart(input.cartId);

      return order;
    });
  }

  async getOrderById(orderId: string) {
    const order = await db.query.orders.findFirst({
      where: (o, { eq }) => eq(o.id, orderId),
      with: {
        items: true,
        addresses: true,
        payments: true,
      },
    });

    return order ?? null;
  }

  async getOrderByNumber(orderNumber: string) {
    const order = await db.query.orders.findFirst({
      where: (o, { eq }) => eq(o.orderNumber, orderNumber),
      with: {
        items: true,
        addresses: true,
        payments: true,
      },
    });

    return order ?? null;
  }

  async listUserOrders(userId: string) {
    return db.query.orders.findMany({
      where: (o, { eq }) => eq(o.userId, userId),
      with: {
        items: true,
      },
      orderBy: (o, { desc }) => [desc(o.createdAt)],
    });
  }

  async updateOrderStatus(orderId: string, status: OrderStatus, tx?: DrizzleTx) {
    const client = tx ?? db;
    const [updated] = await client
      .update(orders)
      .set({ status, updatedAt: new Date() })
      .where(eq(orders.id, orderId))
      .returning();

    return updated ?? null;
  }
}

export const orderService = new OrderService();
