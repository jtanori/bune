import { DomainError } from "@/infrastructure/errors/domain-error";
import { randomBytes } from "node:crypto";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { db, DrizzleTx } from "../../infrastructure/db/client";
import { orders, orderItems, orderAddresses, users } from "../../infrastructure/db/schema";
import { cartService } from "../cart/service";
import { inventoryService } from "../inventory/service";
import { calculateOrderTotals } from "../pricing/calculator";
import { CurrencyCode } from "../pricing/types";
import { CheckoutInput, CheckoutInputSchema, OrderStatus } from "./types";

export class OrderService {
  /**
   * Generates a human-friendly unique order number (e.g. ORD-TIMESTAMP-RANDOM).
   *
   * ISS-181 / ACCOUNT-AUDIT U-C02: the suffix used to be four characters from
   * `Math.random()`, and the timestamp is predictable to the second, so the
   * whole number was enumerable — which mattered because the storefront order
   * page had no authorization at all. It has one now, and this removes the
   * second half of that pair rather than relying on the first.
   *
   * `randomBytes` rather than `Math.random()` because the latter is not
   * cryptographic and its sequence is recoverable from a few outputs.
   *
   * Existing numbers stay valid: lookup is by exact value, so nothing needs
   * migrating.
   */
  private generateOrderNumber(): string {
    const timestamp = Date.now().toString(36).toUpperCase();
    const randomSuffix = randomBytes(5).toString("hex").toUpperCase().slice(0, 8);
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
      throw new DomainError("not_found", "Cart is empty or not found.");
    }

    // 3. Execute atomic transaction
    return db.transaction(async (tx) => {
      // ISS-163: an account that is being anonymized must not create new
      // commerce. The share lock coordinates with the deletion executor's user
      // update, so a checkout that starts after deactivation fails instead of
      // writing a fresh order for a deleted subject.
      if (input.userId) {
        const [buyer] = await tx
          .select({ isActive: users.isActive })
          .from(users)
          .where(eq(users.id, input.userId))
          .limit(1)
          .for("share");
        if (!buyer?.isActive) {
          throw new DomainError("forbidden", "Account is inactive");
        }
      }

      // 3a. Reserve inventory with row locks
      await inventoryService.reserveStock(
        cart.items.map((i) => ({ variantId: i.variantId, quantity: i.quantity })),
        tx,
      );

      // 3b. Calculate server-authoritative totals. Customization deltas
      // (ISS-115) were resolved server-side when the cart was read; the
      // effective unit price is base + per-unit deltas.
      const totals = calculateOrderTotals({
        items: cart.items.map((i) => ({
          unitPriceInCents: i.unitPriceInCents + i.optionsDeltaInCents,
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
          ...input.consent,
        })
        .returning();

      if (!order) throw new Error("Failed to create order record");

      // 3d. Snapshot order line items immutably (including resolved
      // customization selections — ISS-115 options_snapshot)
      for (const item of cart.items) {
        await tx.insert(orderItems).values({
          orderId: order.id,
          variantId: item.variantId,
          productTitle: item.productTitle,
          variantName: item.variantName,
          sku: item.sku,
          unitPriceInCents: item.unitPriceInCents + item.optionsDeltaInCents,
          quantity: item.quantity,
          totalPriceInCents: item.totalPriceInCents,
          optionsSnapshot: item.selectedOptions,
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

      // 3f. Clear shopping cart unless the caller defers it. Checkout defers
      // clearing so a definitive payment failure keeps the cart retryable.
      if (input.clearCart) {
        await cartService.clearCart(input.cartId);
      }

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

  /**
   * Finds the newest order for one checkout attempt family: the original cart
   * key or any `key_r_<cancelledOrderId>` retry derived from it.
   */
  async getLatestOrderByIdempotencyPrefix(prefix: string) {
    const retryPrefix = `${prefix}_r_`;
    const [order] = await db
      .select()
      .from(orders)
      .where(
        or(
          eq(orders.idempotencyKey, prefix),
          sql`left(${orders.idempotencyKey}, ${retryPrefix.length}) = ${retryPrefix}`,
        ),
      )
      .orderBy(desc(orders.createdAt))
      .limit(1);

    return order ?? null;
  }

  /**
   * Cancels only a `pending_payment` order and releases its reserved stock in a
   * single transaction. A webhook may have settled the order between the
   * provider failure and this call; in that case nothing is cancelled or
   * released.
   */
  async cancelPendingOrderAndReleaseStock(orderId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const [cancelled] = await tx
        .update(orders)
        .set({ status: "cancelled", updatedAt: new Date() })
        .where(and(eq(orders.id, orderId), eq(orders.status, "pending_payment")))
        .returning({ id: orders.id });

      if (!cancelled) return false;

      const items = await tx
        .select({ variantId: orderItems.variantId, quantity: orderItems.quantity })
        .from(orderItems)
        .where(eq(orderItems.orderId, orderId));

      await inventoryService.releaseReservation(
        items
          .filter((item): item is typeof item & { variantId: string } => Boolean(item.variantId))
          .map((item) => ({ variantId: item.variantId, quantity: item.quantity })),
        tx,
      );

      return true;
    });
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
