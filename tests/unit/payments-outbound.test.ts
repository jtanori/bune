import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StripeAdapter } from "../../src/modules/payments/stripe";
import { ConektaAdapter } from "../../src/modules/payments/conekta";
import {
  paymentService,
  upsertPaymentRecord,
  type PaymentStore,
} from "../../src/modules/payments/service";
import {
  PaymentProviderError,
  type PaymentOrderInput,
} from "../../src/modules/payments/types";
import {
  CheckoutPaymentError,
  nextOrderAttemptKey,
  paymentFailureDisposition,
  planCheckoutReplay,
  providerIdempotencyKey,
  stableCheckoutIdempotencyKey,
} from "../../src/modules/payments/checkout";

const stripeOrder: PaymentOrderInput = {
  id: "11111111-1111-1111-1111-111111111111",
  orderNumber: "ORD-STRIPE-001",
  totalInCents: 5900,
  currency: "USD",
  customerEmail: "buyer@example.com",
  customerName: "Buyer Example",
  items: [{ title: "Minimalist Wool Hoodie", unitPriceInCents: 2950, quantity: 2 }],
  successUrl: "https://store.test/en/orders/ORD-STRIPE-001?placed=1",
  cancelUrl: "https://store.test/en/checkout",
};

const conektaOrder: PaymentOrderInput = {
  id: "22222222-2222-2222-2222-222222222222",
  orderNumber: "ORD-CONEKTA-001",
  totalInCents: 14500,
  currency: "MXN",
  customerEmail: "comprador@example.com",
  customerName: "Comprador Ejemplo",
  items: [
    { title: "Consultoría de Arquitectura", unitPriceInCents: 14500, quantity: 1 },
  ],
  successUrl: "https://store.test/es-MX/orders/ORD-CONEKTA-001?placed=1",
  cancelUrl: "https://store.test/es-MX/checkout",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Outbound payment session creation", () => {
  const stripe = new StripeAdapter();
  const conekta = new ConektaAdapter();
  const fetchMock = vi.fn();

  function firstFetchCall(): { url: string; init: RequestInit } {
    const call = fetchMock.mock.calls[0];
    if (!call) throw new Error("fetch was not called");
    return { url: String(call[0]), init: call[1] as RequestInit };
  }

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("STRIPE_SECRET_KEY", "");
    vi.stubEnv("CONEKTA_PRIVATE_KEY", "");
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("reports Stripe not_configured without calling fetch when the key is absent", async () => {
    const result = await stripe.createPaymentSession(stripeOrder, "idem_stripe_unconfigured");

    expect(result).toEqual({ status: "not_configured", provider: "stripe" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a Stripe Checkout Session with auth, form body and idempotency headers", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: "cs_123",
        url: "https://checkout.stripe.test/cs_123",
        status: "open",
        amount_total: 5900,
        currency: "usd",
      })
    );

    const result = await stripe.createPaymentSession(stripeOrder, "idem_stripe_001");
    const { url, init } = firstFetchCall();

    expect(url).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk_test_123");
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(headers["Idempotency-Key"]).toBe("idem_stripe_001");

    const form = new URLSearchParams(String(init.body));
    expect(form.get("mode")).toBe("payment");
    expect(form.get("success_url")).toBe(stripeOrder.successUrl);
    expect(form.get("cancel_url")).toBe(stripeOrder.cancelUrl);
    expect(form.get("client_reference_id")).toBe(stripeOrder.id);
    expect(form.get("metadata[orderId]")).toBe(stripeOrder.id);
    expect(form.get("metadata[orderNumber]")).toBe(stripeOrder.orderNumber);
    expect(form.get("payment_intent_data[metadata][orderId]")).toBe(stripeOrder.id);
    expect(form.get("payment_intent_data[metadata][orderNumber]")).toBe(
      stripeOrder.orderNumber
    );
    expect(form.get("customer_email")).toBe("buyer@example.com");
    expect(form.get("line_items[0][price_data][currency]")).toBe("usd");
    expect(form.get("line_items[0][price_data][product_data][name]")).toBe(
      "Minimalist Wool Hoodie"
    );
    expect(form.get("line_items[0][price_data][unit_amount]")).toBe("2950");
    expect(form.get("line_items[0][quantity]")).toBe("2");

    expect(result).toMatchObject({
      status: "created",
      provider: "stripe",
      externalId: "cs_123",
      clientSecret: null,
      redirectUrl: "https://checkout.stripe.test/cs_123",
      amountInCents: 5900,
      currency: "USD",
      providerStatus: "open",
    });
  });

  it("surfaces Stripe 4xx responses as non-retryable structured errors", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { message: "Your card was declined." } }, 402)
    );

    await expect(
      stripe.createPaymentSession(stripeOrder, "idem_stripe_declined")
    ).rejects.toMatchObject({
      name: "PaymentProviderError",
      provider: "stripe",
      code: "http_402",
      statusCode: 402,
      retryable: false,
    });
  });

  it("surfaces Stripe 5xx responses as retryable structured errors", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
    fetchMock.mockResolvedValue(jsonResponse({ error: { message: "upstream boom" } }, 503));

    await expect(
      stripe.createPaymentSession(stripeOrder, "idem_stripe_5xx")
    ).rejects.toMatchObject({
      provider: "stripe",
      code: "http_503",
      statusCode: 503,
      retryable: true,
    });
  });

  it("surfaces Stripe timeouts and transport failures as retryable errors", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
    fetchMock.mockRejectedValueOnce(new DOMException("timed out", "TimeoutError"));

    await expect(
      stripe.createPaymentSession(stripeOrder, "idem_stripe_timeout")
    ).rejects.toMatchObject({ code: "timeout", retryable: true });

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(
      stripe.createPaymentSession(stripeOrder, "idem_stripe_network")
    ).rejects.toMatchObject({ code: "network_error", retryable: true });
  });

  it("rejects an empty idempotency key before calling the provider", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");

    await expect(stripe.createPaymentSession(stripeOrder, "   ")).rejects.toBeInstanceOf(
      PaymentProviderError
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports Conekta not_configured without calling fetch when the key is absent", async () => {
    const result = await conekta.createPaymentSession(conektaOrder, "idem_conekta_unconfigured");

    expect(result).toEqual({ status: "not_configured", provider: "conekta" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a Conekta order with JSON body, vendor headers and idempotency key", async () => {
    vi.stubEnv("CONEKTA_PRIVATE_KEY", "key_test_123");
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: "ord_conekta_123",
        payment_status: "pending_payment",
        amount: 14500,
        currency: "MXN",
        checkout: { url: "https://pay.conekta.test/checkout/abc" },
      })
    );

    const result = await conekta.createPaymentSession(conektaOrder, "idem_conekta_001");
    const { url, init } = firstFetchCall();

    expect(url).toBe("https://api.conekta.io/orders");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer key_test_123");
    expect(headers.Accept).toBe("application/vnd.conekta-v2.1.0+json");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["Accept-Language"]).toBe("en");
    expect(headers["Idempotency-Key"]).toBe("idem_conekta_001");

    const body = JSON.parse(String(init.body)) as {
      currency: string;
      customer_info: { name: string; email?: string };
      line_items: Array<{ name: string; unit_price: number; quantity: number }>;
      metadata: { orderId: string; orderNumber: string };
      checkout: {
        type: string;
        allowed_payment_methods: string[];
        success_url?: string;
        failure_url?: string;
      };
    };

    expect(body.currency).toBe("MXN");
    expect(body.customer_info).toEqual({
      name: "Comprador Ejemplo",
      email: "comprador@example.com",
    });
    expect(body.line_items).toEqual([
      { name: "Consultoría de Arquitectura", unit_price: 14500, quantity: 1 },
    ]);
    expect(body.metadata).toEqual({
      orderId: conektaOrder.id,
      orderNumber: conektaOrder.orderNumber,
    });
    expect(body.checkout.type).toBe("HostedPayment");
    expect(body.checkout.allowed_payment_methods).toEqual(["card", "cash", "bank_transfer"]);
    expect(body.checkout.success_url).toBe(conektaOrder.successUrl);
    expect(body.checkout.failure_url).toBe(conektaOrder.cancelUrl);

    expect(result).toMatchObject({
      status: "created",
      provider: "conekta",
      externalId: "ord_conekta_123",
      clientSecret: null,
      redirectUrl: "https://pay.conekta.test/checkout/abc",
      amountInCents: 14500,
      currency: "MXN",
      providerStatus: "pending_payment",
    });
  });

  it("surfaces Conekta 422 responses as non-retryable structured errors", async () => {
    vi.stubEnv("CONEKTA_PRIVATE_KEY", "key_test_123");
    fetchMock.mockResolvedValue(
      jsonResponse({ details: [{ message: "line_items is required" }] }, 422)
    );

    await expect(
      conekta.createPaymentSession(conektaOrder, "idem_conekta_422")
    ).rejects.toMatchObject({
      name: "PaymentProviderError",
      provider: "conekta",
      code: "http_422",
      statusCode: 422,
      retryable: false,
    });
  });

  it("delegates session creation through PaymentService", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_service");
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: "cs_service",
        url: "https://checkout.stripe.test/cs_service",
        status: "open",
        amount_total: 5900,
        currency: "usd",
      })
    );

    const result = await paymentService.createPaymentSession(
      "stripe",
      stripeOrder,
      "idem_service_001"
    );

    expect(result.status).toBe("created");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("Checkout payment guards", () => {
  it("maps the not-configured state to a catalog key without throwing", () => {
    const error = new CheckoutPaymentError("payment_not_configured", "stripe");

    expect(error).toMatchObject({
      code: "payment_not_configured",
      messageKey: "Checkout.paymentNotConfigured",
      retryable: false,
    });
  });

  it("treats a cancelled replay as a failed attempt, not a settled checkout", () => {
    expect(planCheckoutReplay("cancelled")).toBe("retry_new_order");
    expect(planCheckoutReplay("pending_payment")).toBe("create_session");
    expect(planCheckoutReplay("paid")).toBe("settled");
    expect(planCheckoutReplay("refunded")).toBe("settled");
  });

  it("derives a fresh, bounded order key for a cancelled attempt", () => {
    const base = stableCheckoutIdempotencyKey("cart-1", [
      { id: "item-a", quantity: 1 },
    ]);
    const first = nextOrderAttemptKey(base, "order-1");
    const second = nextOrderAttemptKey(base, "order-2");

    expect(first).toBe(`${base}_r_order-1`);
    expect(first).not.toBe(second);
    expect(first.length).toBeLessThanOrEqual(255);
  });

  it("scopes provider idempotency per order", () => {
    expect(providerIdempotencyKey("order-1")).toBe("checkout_order-1");
    expect(providerIdempotencyKey("order-1")).not.toBe(
      providerIdempotencyKey("order-2")
    );
  });

  it("keeps ambiguous failures pending and cancels definitive failures", () => {
    const retryable = new PaymentProviderError({
      provider: "stripe",
      code: "timeout",
      message: "timeout",
      retryable: true,
    });
    const nonRetryable = new PaymentProviderError({
      provider: "stripe",
      code: "http_402",
      message: "declined",
      statusCode: 402,
      retryable: false,
    });

    expect(paymentFailureDisposition(retryable)).toBe("keep_pending");
    expect(paymentFailureDisposition(nonRetryable)).toBe("cancel_and_release");
  });

  it("derives a stable idempotency key from cart state", () => {
    const first = stableCheckoutIdempotencyKey("cart-1", [
      { id: "item-b", quantity: 1 },
      { id: "item-a", quantity: 2 },
    ]);
    const reordered = stableCheckoutIdempotencyKey("cart-1", [
      { id: "item-a", quantity: 2 },
      { id: "item-b", quantity: 1 },
    ]);
    const changed = stableCheckoutIdempotencyKey("cart-1", [
      { id: "item-a", quantity: 3 },
      { id: "item-b", quantity: 1 },
    ]);

    expect(first).toBe(reordered);
    expect(first).not.toBe(changed);
    expect(first).toMatch(/^checkout_[a-f0-9]{64}$/);
  });
});

describe("Payment row update-or-insert", () => {
  function createStore(existing: { id: string; status: string; payload: Record<string, unknown> } | null) {
    const updates: Array<{ id: string; values: unknown }> = [];
    const inserts: unknown[] = [];
    const store: PaymentStore = {
      async findPaymentByExternalId() {
        return existing;
      },
      async updatePayment(id, values) {
        updates.push({ id, values });
      },
      async insertPayment(values) {
        inserts.push(values);
      },
    };
    return { store, updates, inserts };
  }

  const base = {
    orderId: "order-1",
    provider: "stripe" as const,
    externalId: "cs_123",
    amountInCents: 5900,
    currency: "USD",
  };

  it("updates the existing row instead of inserting a duplicate external_id", async () => {
    const { store, updates, inserts } = createStore({
      id: "payment-1",
      status: "pending",
      payload: {
        clientSecret: null,
        redirectUrl: "https://checkout.stripe.test/cs_123",
        providerStatus: "open",
      },
    });

    await upsertPaymentRecord(
      {
        ...base,
        status: "succeeded",
        payload: { eventId: "evt_1", eventType: "checkout.session.completed" },
      },
      store
    );

    expect(inserts).toHaveLength(0);
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({
      id: "payment-1",
      values: {
        status: "succeeded",
        payload: {
          clientSecret: null,
          redirectUrl: "https://checkout.stripe.test/cs_123",
          providerStatus: "open",
          eventId: "evt_1",
        },
      },
    });
  });

  it("inserts when no row exists for the external_id", async () => {
    const { store, updates, inserts } = createStore(null);

    await upsertPaymentRecord(
      { ...base, status: "pending", payload: { redirectUrl: "https://checkout.test" } },
      store
    );

    expect(updates).toHaveLength(0);
    expect(inserts).toHaveLength(1);
    expect(inserts[0]).toMatchObject({ externalId: "cs_123", status: "pending" });
  });

  it("does not downgrade a terminal webhook status when checkout persists late", async () => {
    const { store, updates } = createStore({
      id: "payment-1",
      status: "succeeded",
      payload: { eventId: "evt_1" },
    });

    await upsertPaymentRecord(
      { ...base, status: "pending", payload: { redirectUrl: "https://checkout.test" } },
      store
    );

    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ values: { status: "succeeded" } });
  });
});
