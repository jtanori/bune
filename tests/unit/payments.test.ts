import { describe, it, expect, afterEach, vi } from "vitest";
import { StripeAdapter } from "../../src/modules/payments/stripe";
import { WebhookValidationError } from "../../src/modules/payments/types";
import { ConektaAdapter } from "../../src/modules/payments/conekta";

describe("Payment Adapters Unit Tests", () => {
  const secret = "test_webhook_secret_key_123456789";
  const stripe = new StripeAdapter();
  const conekta = new ConektaAdapter();

  it("verifies valid Stripe HMAC-SHA256 signature", () => {
    const rawBody = JSON.stringify({
      id: "evt_123",
      type: "payment_intent.succeeded",
      data: {
        object: {
          id: "pi_123",
          amount_received: 5900,
          currency: "usd",
          metadata: { orderId: "11111111-1111-1111-1111-111111111111" },
        },
      },
    });

    const header = StripeAdapter.generateSignatureHeader(rawBody, secret);
    const isValid = stripe.verifyWebhookSignature(rawBody, header, secret);
    expect(isValid).toBe(true);

    const event = stripe.parseWebhookEvent(rawBody, header, secret);
    expect(event.eventId).toBe("evt_123");
    expect(event.status).toBe("succeeded");
    expect(event.amountInCents).toBe(5900);
    expect(event.currency).toBe("USD");
  });

  it("rejects tampered Stripe payload and expired timestamps", () => {
    const rawBody = JSON.stringify({ id: "evt_123" });
    const header = StripeAdapter.generateSignatureHeader(rawBody, secret);

    const isTampered = stripe.verifyWebhookSignature(
      JSON.stringify({ id: "evt_hacked" }),
      header,
      secret,
    );
    expect(isTampered).toBe(false);

    // Timestamp 10 minutes ago (> 300s tolerance)
    const oldTimestamp = Math.floor(Date.now() / 1000) - 600;
    const oldHeader = StripeAdapter.generateSignatureHeader(rawBody, secret, oldTimestamp);
    expect(stripe.verifyWebhookSignature(rawBody, oldHeader, secret)).toBe(false);
  });

  it.each(["stripe", "conekta"] as const)(
    "rejects malformed %s webhook bodies after signature verification",
    (provider) => {
      const parse = (body: string) =>
        provider === "stripe"
          ? stripe.parseWebhookEvent(
              body,
              StripeAdapter.generateSignatureHeader(body, secret),
              secret,
            )
          : conekta.parseWebhookEvent(
              body,
              ConektaAdapter.generateSignatureHeader(body, secret),
              secret,
            );
      for (const body of ["{", "{}", JSON.stringify({ data: { object: {} } })]) {
        expect(() => parse(body)).toThrow(WebhookValidationError);
      }
    },
  );

  it("verifies valid Conekta digest signature and maps events", () => {
    const rawBody = JSON.stringify({
      id: "evt_conekta_999",
      type: "order.paid",
      data: {
        object: {
          id: "ord_conekta_1",
          amount: 14500,
          currency: "mxn",
          metadata: { orderId: "22222222-2222-2222-2222-222222222222" },
        },
      },
    });

    const header = ConektaAdapter.generateSignatureHeader(rawBody, secret);
    const isValid = conekta.verifyWebhookSignature(rawBody, header, secret);
    expect(isValid).toBe(true);

    const event = conekta.parseWebhookEvent(rawBody, header, secret);
    expect(event.eventId).toBe("evt_conekta_999");
    expect(event.status).toBe("succeeded");
    expect(event.amountInCents).toBe(14500);
    expect(event.currency).toBe("MXN");
  });
});

describe("Conekta webhook secret resolution (ISS-122)", () => {
  const adapter = new ConektaAdapter();
  const rawBody = JSON.stringify({ id: "evt_iss122_unit", type: "order.paid" });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("prefers CONEKTA_WEBHOOK_SECRET over CONEKTA_SECRET_KEY", () => {
    vi.stubEnv("CONEKTA_WEBHOOK_SECRET", "whsec_preferred_abc");
    vi.stubEnv("CONEKTA_SECRET_KEY", "key_legacy_xyz");

    const preferred = ConektaAdapter.generateSignatureHeader(rawBody, "whsec_preferred_abc");
    const legacy = ConektaAdapter.generateSignatureHeader(rawBody, "key_legacy_xyz");

    expect(adapter.verifyWebhookSignature(rawBody, preferred)).toBe(true);
    expect(adapter.verifyWebhookSignature(rawBody, legacy)).toBe(false);
  });

  it("falls back to CONEKTA_SECRET_KEY when CONEKTA_WEBHOOK_SECRET is unset", () => {
    vi.stubEnv("CONEKTA_WEBHOOK_SECRET", "");
    vi.stubEnv("CONEKTA_SECRET_KEY", "key_legacy_xyz");

    const legacy = ConektaAdapter.generateSignatureHeader(rawBody, "key_legacy_xyz");
    expect(adapter.verifyWebhookSignature(rawBody, legacy)).toBe(true);
  });

  it("uses the dev-only default when neither variable is set", () => {
    vi.stubEnv("CONEKTA_WEBHOOK_SECRET", "");
    vi.stubEnv("CONEKTA_SECRET_KEY", "");

    const devDefault = ConektaAdapter.generateSignatureHeader(rawBody, "key_default_dev_secret");
    expect(adapter.verifyWebhookSignature(rawBody, devDefault)).toBe(true);
  });

  it("an explicit secret parameter wins over environment resolution", () => {
    vi.stubEnv("CONEKTA_WEBHOOK_SECRET", "whsec_env_value");

    const explicit = ConektaAdapter.generateSignatureHeader(rawBody, "secret_explicit_param");
    expect(adapter.verifyWebhookSignature(rawBody, explicit, "secret_explicit_param")).toBe(true);
    expect(adapter.verifyWebhookSignature(rawBody, explicit)).toBe(false);
  });
});
