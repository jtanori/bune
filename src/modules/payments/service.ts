import { eq, and } from "drizzle-orm";
import { db, type Database, type DrizzleTx } from "../../infrastructure/db/client";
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
  PaymentOrderInput,
  PaymentProviderAdapter,
  PaymentProviderName,
  PaymentSessionCreated,
  PaymentSessionResult,
} from "./types";
import { createLogger } from "@/infrastructure/logging/logger";

const logger = createLogger("payments");

export interface PaymentRecordValues {
  orderId: string;
  provider: PaymentProviderName;
  status: string;
  amountInCents: number;
  currency: string;
  payload: Record<string, unknown>;
}

export interface PaymentStoreRow {
  id: string;
  status: string;
  payload: Record<string, unknown>;
}

export interface PaymentStore {
  findPaymentByExternalId(externalId: string): Promise<PaymentStoreRow | null>;
  updatePayment(id: string, values: PaymentRecordValues): Promise<void>;
  insertPayment(values: PaymentRecordValues & { externalId: string }): Promise<void>;
}

const TERMINAL_PAYMENT_STATUSES = new Set(["succeeded", "failed", "refunded"]);

export function createDrizzlePaymentStore(client: Database | DrizzleTx): PaymentStore {
  return {
    async findPaymentByExternalId(externalId) {
      const [row] = await client
        .select({ id: payments.id, status: payments.status, payload: payments.payload })
        .from(payments)
        .where(eq(payments.externalId, externalId))
        .limit(1);

      if (!row) return null;
      return {
        id: row.id,
        status: row.status,
        payload: (row.payload ?? {}) as Record<string, unknown>,
      };
    },
    async updatePayment(id, values) {
      await client.update(payments).set(values).where(eq(payments.id, id));
    },
    async insertPayment(values) {
      await client.insert(payments).values(values);
    },
  };
}

/**
 * Update-or-insert by external_id. This is the only write path for payment rows:
 * checkout stores the created session, and webhooks update the same row rather
 * than inserting a duplicate (external_id is UNIQUE).
 */
export async function upsertPaymentRecord(
  input: PaymentRecordValues & { externalId: string },
  store: PaymentStore
): Promise<void> {
  const existing = await store.findPaymentByExternalId(input.externalId);
  if (!existing) {
    await store.insertPayment(input);
    return;
  }

  const status =
    TERMINAL_PAYMENT_STATUSES.has(existing.status) && input.status === "pending"
      ? existing.status
      : input.status;

  await store.updatePayment(existing.id, {
    orderId: input.orderId,
    provider: input.provider,
    status,
    amountInCents: input.amountInCents,
    currency: input.currency,
    payload: { ...existing.payload, ...input.payload },
  });
}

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

  isConfigured(provider: PaymentProviderName): boolean {
    return this.getAdapter(provider).isConfigured();
  }

  /**
   * Opens an outbound payment session through the selected adapter.
   * Persistence is intentionally separate so checkout can decide when a session
   * is ready to be recorded.
   */
  async createPaymentSession(
    provider: PaymentProviderName,
    order: PaymentOrderInput,
    idempotencyKey: string
  ): Promise<PaymentSessionResult> {
    return this.getAdapter(provider).createPaymentSession(order, idempotencyKey);
  }

  /**
   * Persists the created session in payments.payload, keyed by external_id.
   * clientSecret/redirectUrl live only in payload; no schema columns are added.
   */
  async persistPaymentSession(params: {
    orderId: string;
    provider: PaymentProviderName;
    session: PaymentSessionCreated;
  }): Promise<void> {
    const { orderId, provider, session } = params;
    await upsertPaymentRecord(
      {
        orderId,
        provider,
        externalId: session.externalId,
        status: "pending",
        amountInCents: session.amountInCents,
        currency: session.currency,
        payload: {
          provider,
          externalId: session.externalId,
          providerStatus: session.providerStatus,
          clientSecret: session.clientSecret,
          redirectUrl: session.redirectUrl,
          session: session.raw,
        },
      },
      createDrizzlePaymentStore(db)
    );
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

      // 2b. Update-or-insert the payment row keyed by external_id
      await upsertPaymentRecord(
        {
          orderId: event.orderId,
          externalId: event.externalPaymentId,
          provider: event.provider,
          status: event.status,
          amountInCents: event.amountInCents,
          currency: event.currency,
          payload: event.rawPayload,
        },
        createDrizzlePaymentStore(tx)
      );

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
        logger.warn("Failed to send order confirmation email", {
          orderId: event.orderId,
          error: err,
        });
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
