import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as conektaWebhookHandler } from "../../src/app/api/webhooks/conekta/route";
import { ConektaAdapter } from "../../src/modules/payments/conekta";
import { catalogService } from "../../src/modules/catalog/service";
import { cartService } from "../../src/modules/cart/service";
import { orderService } from "../../src/modules/orders/service";

/**
 * ISS-122 production-parity evidence: with ONLY the documented
 * `CONEKTA_WEBHOOK_SECRET` set (`CONEKTA_SECRET_KEY` unset/empty), the live
 * route handler must verify a webhook signed with that value (200) and stay
 * fail-closed on mismatch (400). Before the fix the adapter read
 * `CONEKTA_SECRET_KEY`, so a deployment configured per `.env.example` would
 * have verified against the public dev-default secret.
 *
 * Complements tests/integration/webhooks.test.ts, whose hermetic fixtures
 * stub BOTH variable names to the same value (ISS-120) and are untouched.
 */
describe("Integration: Conekta webhook secret resolution (ISS-122 production parity)", () => {
  let testVariantId: string;

  const PARITY_SECRET = "whsec_prod_parity_secret_A";
  const WRONG_SECRET = "key_forged_secret_B";

  beforeEach(() => {
    // Production-parity env: the documented name is set, the legacy name is not.
    vi.stubEnv("CONEKTA_WEBHOOK_SECRET", PARITY_SECRET);
    vi.stubEnv("CONEKTA_SECRET_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  beforeAll(async () => {
    const prod = await catalogService.createProduct({
      title: `Conekta Parity Product ${Date.now()}`,
      slug: `conekta-parity-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      variants: [
        {
          name: "Standard",
          sku: `SKU-PARITY-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          priceInCents: 5500,
          currency: "USD",
          initialStock: 30,
        },
      ],
    });
    const full = await catalogService.getProductById(prod.id);
    testVariantId = full!.variants[0]!.id;
  });

  async function createPendingOrder(emailPrefix: string) {
    const cartId = await cartService.getOrCreateGuestCart(`${emailPrefix}_${Date.now()}`);
    await cartService.addItem(cartId, { variantId: testVariantId, quantity: 1 });
    return orderService.checkout({
      cartId,
      guestEmail: `${emailPrefix}@commerce.local`,
      idempotencyKey: `idem_iss122_${emailPrefix}_${Date.now()}`,
      shippingAddress: {
        fullName: "Parity User",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
      billingAddress: {
        fullName: "Parity User",
        line1: "123 Main St",
        city: "Austin",
        state: "TX",
        postalCode: "78701",
        country: "US",
      },
    });
  }

  function parityPayload(orderId: string, amountInCents: number) {
    return JSON.stringify({
      id: `evt_parity_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      type: "order.paid",
      data: {
        object: {
          id: `ord_parity_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          amount: amountInCents,
          currency: "usd",
          metadata: { orderId },
        },
      },
    });
  }

  it("accepts a webhook signed with CONEKTA_WEBHOOK_SECRET when the legacy var is unset", async () => {
    const order = await createPendingOrder("conekta_parity_ok");
    const rawBody = parityPayload(order.id, order.totalInCents);
    const signature = ConektaAdapter.generateSignatureHeader(rawBody, PARITY_SECRET);

    const response = await conektaWebhookHandler(
      new NextRequest("http://localhost:3000/api/webhooks/conekta", {
        method: "POST",
        headers: { "x-conekta-signature": signature },
        body: rawBody,
      })
    );

    expect(response.status).toBe(200);
    const data = await response.json();
    expect(data.status).toBe("processed");
    expect(data.orderId).toBe(order.id);
  });

  it("stays fail-closed (400) for a signature from any other secret", async () => {
    const order = await createPendingOrder("conekta_parity_bad");
    const rawBody = parityPayload(order.id, order.totalInCents);
    const forged = ConektaAdapter.generateSignatureHeader(rawBody, WRONG_SECRET);

    const response = await conektaWebhookHandler(
      new NextRequest("http://localhost:3000/api/webhooks/conekta", {
        method: "POST",
        headers: { "x-conekta-signature": forged },
        body: rawBody,
      })
    );

    expect(response.status).toBe(400);
  });
});