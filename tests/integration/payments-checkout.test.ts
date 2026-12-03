import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../../src/infrastructure/db/client";
import { orders, payments, inventoryLevels } from "../../src/infrastructure/db/schema";
import { catalogService } from "../../src/modules/catalog/service";
import { cartService } from "../../src/modules/cart/service";
import { orderService } from "../../src/modules/orders/service";
import { paymentService } from "../../src/modules/payments/service";
import { StripeAdapter } from "../../src/modules/payments/stripe";
import type { PaymentSessionCreated } from "../../src/modules/payments/types";
import {
  nextOrderAttemptKey,
  stableCheckoutIdempotencyKey,
} from "../../src/modules/payments/checkout";

describe("Integration: checkout session persistence then webhook update", () => {
  let testVariantId: string;
  const webhookSecret = "integration_checkout_secret_123456789";

  beforeAll(async () => {
    const prod = await catalogService.createProduct({
      title: `Checkout Payment Test ${Date.now()}`,
      slug: `checkout-pay-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      variants: [
        {
          name: "Standard",
          sku: `SKU-CHECKOUT-PAY-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          priceInCents: 5900,
          currency: "USD",
          initialStock: 20,
        },
      ],
    });
    const full = await catalogService.getProductById(prod.id);
    if (!full || !full.variants[0]) {
      throw new Error("Failed to create isolated checkout payment product");
    }
    testVariantId = full.variants[0].id;
  });

  it("updates the checkout payment row on webhook instead of inserting a duplicate external_id", async () => {
    const cartId = await cartService.getOrCreateGuestCart(`checkout_pay_${Date.now()}`);
    await cartService.addItem(cartId, { variantId: testVariantId, quantity: 1 });

    const order = await orderService.checkout({
      cartId,
      guestEmail: "checkout-pay@commerce.local",
      idempotencyKey: `idem_checkout_pay_${Date.now()}`,
      shippingAddress: {
        fullName: "Checkout Payer",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
      billingAddress: {
        fullName: "Checkout Payer",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
    });

    const externalId = `cs_checkout_${Date.now()}`;
    const session: PaymentSessionCreated = {
      status: "created",
      provider: "stripe",
      externalId,
      clientSecret: null,
      redirectUrl: `https://checkout.stripe.test/${externalId}`,
      amountInCents: order.totalInCents,
      currency: order.currency,
      providerStatus: "open",
      raw: { id: externalId, status: "open" },
    };

    await paymentService.persistPaymentSession({
      orderId: order.id,
      provider: "stripe",
      session,
    });

    const [createdPayment] = await db
      .select()
      .from(payments)
      .where(eq(payments.externalId, externalId));
    expect(createdPayment).toBeDefined();
    expect(createdPayment?.status).toBe("pending");
    expect(createdPayment?.payload).toMatchObject({
      redirectUrl: session.redirectUrl,
      providerStatus: "open",
    });

    const rawBody = JSON.stringify({
      id: `evt_checkout_${Date.now()}`,
      type: "checkout.session.completed",
      data: {
        object: {
          id: externalId,
          amount_total: order.totalInCents,
          currency: order.currency.toLowerCase(),
          metadata: { orderId: order.id, orderNumber: order.orderNumber },
        },
      },
    });
    const signature = StripeAdapter.generateSignatureHeader(rawBody, webhookSecret);

    const result = await paymentService.processWebhook({
      provider: "stripe",
      rawBody,
      signatureHeader: signature,
      secret: webhookSecret,
    });
    expect(result.status).toBe("processed");
    expect(result.paymentStatus).toBe("succeeded");

    const rows = await db
      .select()
      .from(payments)
      .where(eq(payments.externalId, externalId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.status).toBe("succeeded");
    expect(rows[0]?.payload).toMatchObject({
      redirectUrl: session.redirectUrl,
      providerStatus: "open",
    });

    const [updatedOrder] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(updatedOrder?.status).toBe("paid");

    const [stock] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, testVariantId));
    expect(stock?.reservedStock).toBe(0);
  });

  it("creates a fresh order after a definitive failure cancels the attempt", async () => {
    const cartId = await cartService.getOrCreateGuestCart(`checkout_retry_${Date.now()}`);
    await cartService.addItem(cartId, { variantId: testVariantId, quantity: 1 });

    const cart = await cartService.getCart(cartId);
    if (!cart || cart.items.length === 0) {
      throw new Error("Failed to prepare retry cart");
    }

    const baseKey = stableCheckoutIdempotencyKey(
      cartId,
      cart.items.map((item) => ({ id: item.id, quantity: item.quantity }))
    );

    const checkoutInput = {
      cartId,
      guestEmail: "checkout-retry@commerce.local",
      shippingAddress: {
        fullName: "Checkout Retry",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
      billingAddress: {
        fullName: "Checkout Retry",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
      clearCart: false,
    };

    const first = await orderService.checkout({
      ...checkoutInput,
      idempotencyKey: baseKey,
    });
    expect(first.status).toBe("pending_payment");

    // Deferred clearing keeps the same cart retryable after a cancel.
    const cartAfterOrder = await cartService.getCart(cartId);
    expect(cartAfterOrder?.items).toHaveLength(1);

    const cancelled = await orderService.cancelPendingOrderAndReleaseStock(first.id);
    expect(cancelled).toBe(true);

    const second = await orderService.checkout({
      ...checkoutInput,
      idempotencyKey: nextOrderAttemptKey(baseKey, first.id),
    });
    expect(second.id).not.toBe(first.id);
    expect(second.status).toBe("pending_payment");

    const latest = await orderService.getLatestOrderByIdempotencyPrefix(baseKey);
    expect(latest?.id).toBe(second.id);

    const [stock] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, testVariantId));
    expect(stock?.reservedStock).toBe(1);
  });
});
