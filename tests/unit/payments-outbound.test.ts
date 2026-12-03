import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StripeAdapter } from "../../src/modules/payments/stripe";
import { ConektaAdapter } from "../../src/modules/payments/conekta";
import { paymentService } from "../../src/modules/payments/service";
import {
  PaymentProviderError,
  type PaymentOrderInput,
} from "../../src/modules/payments/types";

const stripeOrder: PaymentOrderInput = {
  id: "11111111-1111-1111-1111-111111111111",
  orderNumber: "ORD-STRIPE-001",
  totalInCents: 5900,
  currency: "USD",
  customerEmail: "buyer@example.com",
  customerName: "Buyer Example",
  items: [{ title: "Minimalist Wool Hoodie", unitPriceInCents: 2950, quantity: 2 }],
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
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("Outbound payment intent creation", () => {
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
    const result = await stripe.createPaymentIntent(stripeOrder, "idem_stripe_unconfigured");

    expect(result).toEqual({ status: "not_configured", provider: "stripe" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates a Stripe PaymentIntent with auth, form body and idempotency headers", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: "pi_123",
        client_secret: "pi_123_secret_456",
        status: "requires_payment_method",
        amount: 5900,
        currency: "usd",
      })
    );

    const result = await stripe.createPaymentIntent(stripeOrder, "idem_stripe_001");
    const { url, init } = firstFetchCall();

    expect(url).toBe("https://api.stripe.com/v1/payment_intents");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk_test_123");
    expect(headers["Content-Type"]).toBe("application/x-www-form-urlencoded");
    expect(headers["Idempotency-Key"]).toBe("idem_stripe_001");

    const form = new URLSearchParams(String(init.body));
    expect(form.get("amount")).toBe("5900");
    expect(form.get("currency")).toBe("usd");
    expect(form.get("automatic_payment_methods[enabled]")).toBe("true");
    expect(form.get("metadata[orderId]")).toBe(stripeOrder.id);
    expect(form.get("metadata[orderNumber]")).toBe(stripeOrder.orderNumber);
    expect(form.get("receipt_email")).toBe("buyer@example.com");

    expect(result).toMatchObject({
      status: "created",
      provider: "stripe",
      externalId: "pi_123",
      clientSecret: "pi_123_secret_456",
      redirectUrl: null,
      amountInCents: 5900,
      currency: "USD",
      providerStatus: "requires_payment_method",
    });
  });

  it("surfaces Stripe 4xx responses as non-retryable structured errors", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");
    fetchMock.mockResolvedValue(
      jsonResponse({ error: { message: "Your card was declined." } }, 402)
    );

    await expect(
      stripe.createPaymentIntent(stripeOrder, "idem_stripe_declined")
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
      stripe.createPaymentIntent(stripeOrder, "idem_stripe_5xx")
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
      stripe.createPaymentIntent(stripeOrder, "idem_stripe_timeout")
    ).rejects.toMatchObject({ code: "timeout", retryable: true });

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(
      stripe.createPaymentIntent(stripeOrder, "idem_stripe_network")
    ).rejects.toMatchObject({ code: "network_error", retryable: true });
  });

  it("rejects an empty idempotency key before calling the provider", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_123");

    await expect(stripe.createPaymentIntent(stripeOrder, "   ")).rejects.toBeInstanceOf(
      PaymentProviderError
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports Conekta not_configured without calling fetch when the key is absent", async () => {
    const result = await conekta.createPaymentIntent(conektaOrder, "idem_conekta_unconfigured");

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

    const result = await conekta.createPaymentIntent(conektaOrder, "idem_conekta_001");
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
      checkout: { type: string; allowed_payment_methods: string[] };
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
      jsonResponse(
        { details: [{ message: "line_items is required" }] },
        422
      )
    );

    await expect(
      conekta.createPaymentIntent(conektaOrder, "idem_conekta_422")
    ).rejects.toMatchObject({
      name: "PaymentProviderError",
      provider: "conekta",
      code: "http_422",
      statusCode: 422,
      retryable: false,
    });
  });

  it("delegates intent creation through PaymentService", async () => {
    vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_service");
    fetchMock.mockResolvedValue(
      jsonResponse({
        id: "pi_service",
        client_secret: "pi_service_secret",
        status: "requires_payment_method",
        amount: 5900,
        currency: "usd",
      })
    );

    const result = await paymentService.createPaymentIntent(
      "stripe",
      stripeOrder,
      "idem_service_001"
    );

    expect(result.status).toBe("created");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
