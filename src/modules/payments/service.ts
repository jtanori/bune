import { eq, and } from "drizzle-orm";
import { db } from "../../infrastructure/db/client";
import {
  payments,
  processedWebhookEvents,
  orders,
  orderItems,
} from "../../infrastructure/db/schema";
import { inventoryService } from "../inventory/service";
import { emailService } from "../email/service";
import { stripeAdapter } from "./stripe";
import { conektaAdapter } from "./conekta";
import {
  PaymentIntentResult,
  PaymentOrderInput,
  PaymentProviderAdapter,
  PaymentProviderName,
} from "./types";

export class PaymentService {
  private adapters = new Map<PaymentProviderName, PaymentProviderAdapter>();

  constructor() {
    this.adapters.set("stripe", stripeAdapter);
    this.adapters.set("conekta", conektaAdapter);
  }

  getAdapter(provider: PaymentProviderName): PaymentProviderAdapter {
    const adapter = this.adapters.get(provider);
    if (!adapter) {
      throw new Error(`Payment provider adapter '${provider}' is not registered.`);
    }
    return adapter;
  }

  /**
   * Opens an outbound payment intent/session through the selected adapter.
   * Checkout wiring is intentionally out of scope here; callers own persistence
   * of the returned externalId/clientSecret/redirectUrl.
   */
  async createPaymentIntent(
    provider: PaymentProviderName,
    order: PaymentOrderInput,
    idempotencyKey: string
  ): Promise<PaymentIntentResult> {
    return this.getAdapter(provider).createPaymentIntent(order, idempotencyKey);
  }

  /**
   * Atomically processes incoming payment webhooks with deduplication replay protection.
   */
  async processWebhook(params: {
    provider: PaymentProviderName;
    rawBody: string;
    signatureHeader: string;
    secret?: string;
  }): Promise<{
    status: "processed" | "already_processed";
    eventId: string;
    orderId?: string;
    paymentStatus?: string;
  }> {
    const adapter = this.getAdapter(params.provider);
    const event = adapter.parseWebhookEvent(
      params.rawBody,
      params.signatureHeader,
      params.secret
    );

    // 1. Idempotency Check: check if event was already processed
    const [existingEvent] = await db
      .select()
      .from(processedWebhookEvents)
      .where(
        and(
          eq(processedWebhookEvents.provider, event.provider),
          eq(processedWebhookEvents.eventId, event.eventId)
        )
      )
      .limit(1);

    if (existingEvent) {
      return {
        status: "already_processed",
        eventId: event.eventId,
        orderId: event.orderId,
      };
    }

    // 2. Atomic processing transaction
    await db.transaction(async (tx) => {
      // 2a. Record in Webhook Deduplication Ledger
      await tx.insert(processedWebhookEvents).values({
        provider: event.provider,
        eventId: event.eventId,
        eventType: event.eventType,
        payload: event.rawPayload,
      });

      // 2b. Record payment transaction
      await tx.insert(payments).values({
        orderId: event.orderId,
        provider: event.provider,
        externalId: event.externalPaymentId,
        status: event.status,
        amountInCents: event.amountInCents,
        currency: event.currency,
        payload: event.rawPayload,
      });

      // 2c. Fetch order items for inventory commit/release
      const items = await tx
        .select()
        .from(orderItems)
        .where(eq(orderItems.orderId, event.orderId));

      const stockItems = items
        .filter((i): i is typeof i & { variantId: string } => Boolean(i.variantId))
        .map((i) => ({ variantId: i.variantId, quantity: i.quantity }));

      // 2d. Update order status and reconcile inventory
      if (event.status === "succeeded") {
        await tx
          .update(orders)
          .set({ status: "paid", updatedAt: new Date() })
          .where(eq(orders.id, event.orderId));

        await inventoryService.commitStock(stockItems, tx);
      } else if (event.status === "failed") {
        await tx
          .update(orders)
          .set({ status: "cancelled", updatedAt: new Date() })
          .where(eq(orders.id, event.orderId));

        await inventoryService.releaseReservation(stockItems, tx);
      }
    });

    // 3. Dispatch transactional confirmation email (asynchronous / non-blocking)
    if (event.status === "succeeded") {
      emailService.sendOrderConfirmation(event.orderId).catch((err) => {
        console.warn(`[PaymentService] Failed to send order confirmation email for ${event.orderId}:`, err);
      });
    }

    return {
      status: "processed",
      eventId: event.eventId,
      orderId: event.orderId,
      paymentStatus: event.status,
    };
  }
}

export const paymentService = new PaymentService();
