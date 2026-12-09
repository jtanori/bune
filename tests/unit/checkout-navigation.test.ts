import { describe, expect, it } from "vitest";
import enMessages from "../../messages/en.json";
import esMxMessages from "../../messages/es-MX.json";
import {
  CHECKOUT_FAILURE_TRANSLATION_KEYS,
  CheckoutPaymentError,
  planCheckoutNavigation,
  type CheckoutNavigationResult,
} from "../../src/modules/payments/checkout";

function result(overrides: Partial<CheckoutNavigationResult> = {}): CheckoutNavigationResult {
  return {
    orderNumber: "ORD-TEST-0001",
    redirectUrl: null,
    paymentStatus: "not_configured",
    ...overrides,
  };
}

describe("planCheckoutNavigation (ISS-105 client half)", () => {
  it("sends the buyer to the provider redirectUrl when a session was created", () => {
    const plan = planCheckoutNavigation({
      result: result({
        redirectUrl: "https://checkout.stripe.com/c/pay/cs_test_123",
        paymentStatus: "session_created",
      }),
    });
    expect(plan).toEqual({
      kind: "provider_redirect",
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });
  });

  it("never presents a session_created order without a checkout URL as placed", () => {
    // Degenerate provider response: the order exists but the buyer could not be
    // sent for payment. Routing to confirmation with placed=1 would claim a
    // payment hand-off that never happened.
    const plan = planCheckoutNavigation({
      result: result({ paymentStatus: "session_created", redirectUrl: null }),
    });
    expect(plan).toEqual({
      kind: "order_confirmation",
      orderNumber: "ORD-TEST-0001",
      placed: false,
      notice: null,
    });
  });

  it("marks the deterministic unconfigured flow with the payment_not_configured notice", () => {
    const plan = planCheckoutNavigation({ result: result({ paymentStatus: "not_configured" }) });
    expect(plan).toEqual({
      kind: "order_confirmation",
      orderNumber: "ORD-TEST-0001",
      placed: true,
      notice: "payment_not_configured",
    });
  });

  it("treats already_settled as a plain placed confirmation", () => {
    const plan = planCheckoutNavigation({ result: result({ paymentStatus: "already_settled" }) });
    expect(plan).toEqual({
      kind: "order_confirmation",
      orderNumber: "ORD-TEST-0001",
      placed: true,
      notice: null,
    });
  });

  it("maps every CheckoutPaymentError code to a payment_error plan", () => {
    const codes = ["payment_failed", "payment_pending", "payment_not_configured"] as const;
    for (const code of codes) {
      const plan = planCheckoutNavigation({ error: new CheckoutPaymentError(code, "conekta") });
      expect(plan).toEqual({ kind: "payment_error", code });
    }
  });

  it("rethrows non-payment errors unchanged (by reference)", () => {
    const boom = new Error("db exploded");
    const plan = planCheckoutNavigation({ error: boom });
    expect(plan.kind).toBe("rethrow");
    expect((plan as { kind: "rethrow"; error: unknown }).error).toBe(boom);

    expect(planCheckoutNavigation({ error: "string failure" })).toEqual({
      kind: "rethrow",
      error: "string failure",
    });
  });
});

describe("CHECKOUT_FAILURE_TRANSLATION_KEYS", () => {
  const catalogs = { en: enMessages, "es-MX": esMxMessages } as const;

  it("covers every checkout payment error code exactly once", () => {
    expect(Object.keys(CHECKOUT_FAILURE_TRANSLATION_KEYS).sort()).toEqual([
      "payment_failed",
      "payment_not_configured",
      "payment_pending",
    ]);
  });

  it("resolves to an existing key in both message catalogs", () => {
    for (const [locale, catalog] of Object.entries(catalogs)) {
      for (const [code, key] of Object.entries(CHECKOUT_FAILURE_TRANSLATION_KEYS)) {
        const value = (catalog as { Checkout: Record<string, string> }).Checkout[key];
        expect(value, `${locale} Checkout.${key} (for ${code})`).toBeTruthy();
      }
    }
  });
});
