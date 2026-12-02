import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../../src/infrastructure/db/client";
import { orders, payments, processedWebhookEvents, inventoryLevels } from "../../src/infrastructure/db/schema";
import { catalogService } from "../../src/modules/catalog/service";
import { cartService } from "../../src/modules/cart/service";
import { orderService } from "../../src/modules/orders/service";
import { StripeAdapter } from "../../src/modules/payments/stripe";
import { ConektaAdapter } from "../../src/modules/payments/conekta";
import { paymentService } from "../../src/modules/payments/service";

describe("Integration: Payment Webhooks & Replay Protection Ledger", () => {
  let testVariantId: string;
  const webhookSecret = "integration_test_secret_key_123456789";

  beforeAll(async () => {
    const prod = await catalogService.createProduct({
      title: `Payment Test Product ${Date.now()}`,
      slug: `pay-test-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      variants: [
        {
          name: "Standard",
          sku: `SKU-PAY-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          priceInCents: 5900,
          currency: "USD",
          initialStock: 50,
        },
      ],
    });
    const full = await catalogService.getProductById(prod.id);
    if (!full || !full.variants[0]) {
      throw new Error("Failed to create isolated payment test product");
    }
    testVariantId = full.variants[0].id;
  });

  it("processes successful Stripe payment, records payment, updates order to paid, and commits stock", async () => {
    // 1. Create a real cart and order
    const guestSessionId = `pay_guest_${Date.now()}`;
    const cartId = await cartService.getOrCreateGuestCart(guestSessionId);
    await cartService.addItem(cartId, { variantId: testVariantId, quantity: 1 });

    const order = await orderService.checkout({
      cartId,
      guestEmail: "stripe_payer@commerce.local",
      idempotencyKey: `idem_stripe_${Date.now()}`,
      shippingAddress: {
        fullName: "Jane Doe",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
      billingAddress: {
        fullName: "Jane Doe",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
    });

    const [stockBeforePayment] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, testVariantId));
    expect(stockBeforePayment).toBeDefined();
    if (!stockBeforePayment) throw new Error("Expected stockBeforePayment to exist");

    const totalBefore = stockBeforePayment.totalStock;
    const reservedBefore = stockBeforePayment.reservedStock;

    // 2. Synthesize valid signed Stripe webhook
    const eventId = `evt_stripe_${Date.now()}`;
    const rawBody = JSON.stringify({
      id: eventId,
      type: "payment_intent.succeeded",
      data: {
        object: {
          id: `pi_${Date.now()}`,
          amount_received: order.totalInCents,
          currency: "usd",
          metadata: { orderId: order.id },
        },
      },
    });
    const signatureHeader = StripeAdapter.generateSignatureHeader(rawBody, webhookSecret);

    // 3. Process webhook
    const result = await paymentService.processWebhook({
      provider: "stripe",
      rawBody,
      signatureHeader,
      secret: webhookSecret,
    });

    expect(result.status).toBe("processed");
    expect(result.paymentStatus).toBe("succeeded");

    // 4. Verify order transitioned to paid
    const updatedOrder = await orderService.getOrderById(order.id);
    expect(updatedOrder?.status).toBe("paid");

    // 5. Verify payment row created
    const [paymentRecord] = await db
      .select()
      .from(payments)
      .where(eq(payments.orderId, order.id));
    expect(paymentRecord).toBeDefined();
    if (!paymentRecord) throw new Error("Expected paymentRecord to exist");
    expect(paymentRecord.status).toBe("succeeded");

    // 6. Verify inventory commit (totalStock and reservedStock decreased)
    const [stockAfterPayment] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, testVariantId));
    expect(stockAfterPayment).toBeDefined();
    if (!stockAfterPayment) throw new Error("Expected stockAfterPayment to exist");

    expect(stockAfterPayment.totalStock).toBe(totalBefore - 1);
    expect(stockAfterPayment.reservedStock).toBe(reservedBefore - 1);

    // 7. Verify Idempotency Replay Protection: identical event replay is skipped
    const replayResult = await paymentService.processWebhook({
      provider: "stripe",
      rawBody,
      signatureHeader,
      secret: webhookSecret,
    });
    expect(replayResult.status).toBe("already_processed");

    // Verify deduplication ledger record exists
    const [ledgerEntry] = await db
      .select()
      .from(processedWebhookEvents)
      .where(eq(processedWebhookEvents.eventId, eventId));
    expect(ledgerEntry).toBeDefined();
  });

  it("processes failed Conekta payment, cancels order, and releases reserved stock back to available", async () => {
    // 1. Create cart and order
    const guestSessionId = `conekta_guest_${Date.now()}`;
    const cartId = await cartService.getOrCreateGuestCart(guestSessionId);
    await cartService.addItem(cartId, { variantId: testVariantId, quantity: 2 });

    const order = await orderService.checkout({
      cartId,
      guestEmail: "conekta_payer@commerce.local",
      idempotencyKey: `idem_conekta_${Date.now()}`,
      shippingAddress: {
        fullName: "Carlos Ruiz",
        line1: "Insurgentes Sur 456",
        city: "CDMX",
        state: "CDMX",
        postalCode: "01000",
        country: "MX",
      },
      billingAddress: {
        fullName: "Carlos Ruiz",
        line1: "Insurgentes Sur 456",
        city: "CDMX",
        state: "CDMX",
        postalCode: "01000",
        country: "MX",
      },
    });

    const [stockBeforeFailure] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, testVariantId));
    expect(stockBeforeFailure).toBeDefined();
    if (!stockBeforeFailure) throw new Error("Expected stockBeforeFailure to exist");

    const availableBefore = stockBeforeFailure.availableStock;
    const reservedBefore = stockBeforeFailure.reservedStock;

    // 2. Synthesize failed Conekta event (order.canceled)
    const eventId = `evt_conekta_${Date.now()}`;
    const rawBody = JSON.stringify({
      id: eventId,
      type: "order.canceled",
      data: {
        object: {
          id: `ord_conekta_${Date.now()}`,
          amount: order.totalInCents,
          currency: "mxn",
          metadata: { orderId: order.id },
        },
      },
    });
    const signatureHeader = ConektaAdapter.generateSignatureHeader(rawBody, webhookSecret);

    // 3. Process webhook
    const result = await paymentService.processWebhook({
      provider: "conekta",
      rawBody,
      signatureHeader,
      secret: webhookSecret,
    });

    expect(result.status).toBe("processed");
    expect(result.paymentStatus).toBe("failed");

    // 4. Verify order cancelled
    const updatedOrder = await orderService.getOrderById(order.id);
    expect(updatedOrder?.status).toBe("cancelled");

    // 5. Verify reserved stock was released back to availableStock
    const [stockAfterFailure] = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, testVariantId));
    expect(stockAfterFailure).toBeDefined();
    if (!stockAfterFailure) throw new Error("Expected stockAfterFailure to exist");

    expect(stockAfterFailure.availableStock).toBe(availableBefore + 2);
    expect(stockAfterFailure.reservedStock).toBe(reservedBefore - 2);
  });
});
