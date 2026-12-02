import { describe, it, expect, beforeAll } from "vitest";
import { NextRequest } from "next/server";
import { POST as stripeWebhookHandler } from "../../src/app/api/webhooks/stripe/route";
import { POST as conektaWebhookHandler } from "../../src/app/api/webhooks/conekta/route";
import { StripeAdapter } from "../../src/modules/payments/stripe";
import { ConektaAdapter } from "../../src/modules/payments/conekta";
import { catalogService } from "../../src/modules/catalog/service";
import { cartService } from "../../src/modules/cart/service";
import { orderService } from "../../src/modules/orders/service";

describe("Integration: Live Webhook HTTP Route Handlers", () => {
  let testVariantId: string;

  beforeAll(async () => {
    const prod = await catalogService.createProduct({
      title: `Webhook Test Product ${Date.now()}`,
      slug: `wh-test-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      variants: [
        {
          name: "Standard",
          sku: `SKU-WH-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          priceInCents: 4500,
          currency: "USD",
          initialStock: 30,
        },
      ],
    });
    const full = await catalogService.getProductById(prod.id);
    testVariantId = full!.variants[0]!.id;
  });

  it("handles Stripe webhook POST request via live Next.js route handler", async () => {
    const cartId = await cartService.getOrCreateGuestCart(`stripe_route_${Date.now()}`);
    await cartService.addItem(cartId, { variantId: testVariantId, quantity: 1 });

    const order = await orderService.checkout({
      cartId,
      guestEmail: "stripe_route@commerce.local",
      idempotencyKey: `idem_wh_stripe_${Date.now()}`,
      shippingAddress: {
        fullName: "Test User",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
      billingAddress: {
        fullName: "Test User",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
    });

    const secret = "whsec_default_dev_secret";
    const rawBody = JSON.stringify({
      id: `evt_route_stripe_${Date.now()}`,
      type: "payment_intent.succeeded",
      data: {
        object: {
          id: `pi_route_${Date.now()}`,
          amount_received: order.totalInCents,
          currency: "usd",
          metadata: { orderId: order.id },
        },
      },
    });

    const signature = StripeAdapter.generateSignatureHeader(rawBody, secret);

    const req = new NextRequest("http://localhost:3000/api/webhooks/stripe", {
      method: "POST",
      headers: {
        "stripe-signature": signature,
        "content-type": "application/json",
      },
      body: rawBody,
    });

    const response = await stripeWebhookHandler(req);
    expect(response.status).toBe(200);

    const data = await response.json();
    expect(data.status).toBe("processed");
    expect(data.orderId).toBe(order.id);
  });

  it("handles Conekta webhook POST request via live Next.js route handler", async () => {
    const cartId = await cartService.getOrCreateGuestCart(`conekta_route_${Date.now()}`);
    await cartService.addItem(cartId, { variantId: testVariantId, quantity: 1 });

    const order = await orderService.checkout({
      cartId,
      guestEmail: "conekta_route@commerce.local",
      idempotencyKey: `idem_wh_conekta_${Date.now()}`,
      shippingAddress: {
        fullName: "Test Conekta",
        line1: "Insurgentes 123",
        city: "CDMX",
        state: "CDMX",
        postalCode: "01000",
        country: "MX",
      },
      billingAddress: {
        fullName: "Test Conekta",
        line1: "Insurgentes 123",
        city: "CDMX",
        state: "CDMX",
        postalCode: "01000",
        country: "MX",
      },
    });

    const secret = "key_default_dev_secret";
    const rawBody = JSON.stringify({
      id: `evt_route_conekta_${Date.now()}`,
      type: "order.paid",
      data: {
        object: {
          id: `ord_route_conekta_${Date.now()}`,
          amount: order.totalInCents,
          currency: "mxn",
          metadata: { orderId: order.id },
        },
      },
    });

    const signature = ConektaAdapter.generateSignatureHeader(rawBody, secret);

    const req = new NextRequest("http://localhost:3000/api/webhooks/conekta", {
      method: "POST",
      headers: {
        "x-conekta-signature": signature,
        "content-type": "application/json",
      },
      body: rawBody,
    });

    const response = await conektaWebhookHandler(req);
    expect(response.status).toBe(200);

    const data = await response.json();
    expect(data.status).toBe("processed");
    expect(data.orderId).toBe(order.id);
  });
});
