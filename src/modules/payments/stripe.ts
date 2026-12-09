import crypto from "node:crypto";
import {
  ParsedWebhookEvent,
  PaymentOrderInput,
  PaymentProviderAdapter,
  PaymentProviderError,
  WebhookValidationError,
  PaymentSessionResult,
  requireIdempotencyKey,
  toHttpPaymentError,
  toNetworkPaymentError,
} from "./types";

const STRIPE_CHECKOUT_SESSIONS_URL = "https://api.stripe.com/v1/checkout/sessions";
const PROVIDER_TIMEOUT_MS = 30_000;

interface StripeCheckoutSessionResponse {
  id?: string;
  url?: string | null;
  status?: string;
  amount_total?: number;
  currency?: string;
  payment_status?: string;
}

export class StripeAdapter implements PaymentProviderAdapter {
  readonly name = "stripe" as const;

  isConfigured(): boolean {
    return Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  }

  /**
   * Generates a valid Stripe signature header for testing and validation.
   */
  static generateSignatureHeader(rawBody: string, secret: string, timestamp?: number): string {
    const t = timestamp ?? Math.floor(Date.now() / 1000);
    const payload = `${t}.${rawBody}`;
    const signature = crypto.createHmac("sha256", secret).update(payload, "utf8").digest("hex");
    return `t=${t},v1=${signature}`;
  }

  /**
   * Validates Stripe-Signature header using HMAC-SHA256 and constant-time comparison.
   */
  verifyWebhookSignature(
    rawBody: string,
    signatureHeader: string,
    secret = process.env.STRIPE_WEBHOOK_SECRET || "whsec_default_dev_secret",
    toleranceSeconds = 300,
  ): boolean {
    if (!signatureHeader || !rawBody) return false;

    const parts = signatureHeader.split(",").reduce(
      (acc, item) => {
        const [key, val] = item.trim().split("=");
        if (key && val) acc[key] = val;
        return acc;
      },
      {} as Record<string, string>,
    );

    const timestampStr = parts["t"];
    const expectedSignature = parts["v1"];

    if (!timestampStr || !expectedSignature) return false;

    const timestamp = parseInt(timestampStr, 10);
    if (Number.isNaN(timestamp)) return false;

    // Guard against timestamp replay attacks
    const current = Math.floor(Date.now() / 1000);
    if (Math.abs(current - timestamp) > toleranceSeconds) {
      return false;
    }

    const payload = `${timestamp}.${rawBody}`;
    const computedSignature = crypto
      .createHmac("sha256", secret)
      .update(payload, "utf8")
      .digest("hex");

    try {
      return crypto.timingSafeEqual(
        Buffer.from(computedSignature, "hex"),
        Buffer.from(expectedSignature, "hex"),
      );
    } catch {
      return false;
    }
  }

  /**
   * Parses Stripe webhook event payload and extracts domain identifiers.
   */
  parseWebhookEvent(
    rawBody: string,
    signatureHeader: string,
    secret = process.env.STRIPE_WEBHOOK_SECRET || "whsec_default_dev_secret",
  ): ParsedWebhookEvent {
    if (!this.verifyWebhookSignature(rawBody, signatureHeader, secret)) {
      throw new WebhookValidationError();
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      throw new WebhookValidationError();
    }
    if (
      !parsed ||
      typeof parsed !== "object" ||
      !("data" in parsed) ||
      !parsed.data ||
      typeof parsed.data !== "object" ||
      !("object" in parsed.data) ||
      !parsed.data.object ||
      typeof parsed.data.object !== "object"
    ) {
      throw new WebhookValidationError();
    }
    const event = parsed as {
      id: string;
      type: string;
      data: {
        object: {
          id: string;
          amount?: number;
          amount_received?: number;
          amount_total?: number;
          currency?: string;
          payment_status?: string;
          metadata?: Record<string, string>;
          client_reference_id?: string;
        };
      };
    };

    const obj = event.data.object;
    const orderId = obj.metadata?.orderId || obj.metadata?.order_id || obj.client_reference_id;

    if (!orderId) {
      throw new WebhookValidationError();
    }

    let status: ParsedWebhookEvent["status"] = "pending";
    if (
      event.type === "payment_intent.succeeded" ||
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      status = "succeeded";
    } else if (
      event.type === "payment_intent.payment_failed" ||
      event.type === "charge.failed" ||
      event.type === "checkout.session.async_payment_failed" ||
      event.type === "checkout.session.expired"
    ) {
      status = "failed";
    } else if (event.type === "charge.refunded") {
      status = "refunded";
    }

    return {
      provider: "stripe",
      eventId: event.id,
      eventType: event.type,
      orderId,
      externalPaymentId: obj.id,
      amountInCents: obj.amount_received ?? obj.amount ?? obj.amount_total ?? 0,
      currency: (obj.currency ?? "USD").toUpperCase(),
      status,
      rawPayload: event as unknown as Record<string, unknown>,
    };
  }

  /**
   * Creates a Stripe Checkout Session through the REST API using native fetch.
   * Missing credentials report `not_configured`; configured providers fail
   * closed with a structured PaymentProviderError on transport/HTTP errors.
   */
  async createPaymentSession(
    order: PaymentOrderInput,
    idempotencyKey: string,
  ): Promise<PaymentSessionResult> {
    if (!this.isConfigured()) {
      return { status: "not_configured", provider: "stripe" };
    }

    requireIdempotencyKey("stripe", idempotencyKey);

    if (!order.successUrl || !order.cancelUrl) {
      throw new PaymentProviderError({
        provider: "stripe",
        code: "invalid_request",
        message: "Stripe Checkout Sessions require successUrl and cancelUrl",
      });
    }

    const form = new URLSearchParams();
    form.set("mode", "payment");
    form.set("success_url", order.successUrl);
    form.set("cancel_url", order.cancelUrl);
    form.set("client_reference_id", order.id);
    form.set("metadata[orderId]", order.id);
    form.set("metadata[orderNumber]", order.orderNumber);
    form.set("payment_intent_data[metadata][orderId]", order.id);
    form.set("payment_intent_data[metadata][orderNumber]", order.orderNumber);
    if (order.customerEmail) form.set("customer_email", order.customerEmail);

    const items =
      order.items && order.items.length > 0
        ? order.items
        : [
            {
              title: `Order ${order.orderNumber}`,
              unitPriceInCents: order.totalInCents,
              quantity: 1,
            },
          ];

    items.forEach((item, index) => {
      form.set(`line_items[${index}][price_data][currency]`, order.currency.toLowerCase());
      form.set(`line_items[${index}][price_data][product_data][name]`, item.title);
      form.set(`line_items[${index}][price_data][unit_amount]`, String(item.unitPriceInCents));
      form.set(`line_items[${index}][quantity]`, String(item.quantity));
    });

    let response: Response;
    try {
      response = await fetch(STRIPE_CHECKOUT_SESSIONS_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY?.trim()}`,
          "Content-Type": "application/x-www-form-urlencoded",
          "Idempotency-Key": idempotencyKey,
        },
        body: form.toString(),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
    } catch (error) {
      throw toNetworkPaymentError("stripe", error);
    }

    if (!response.ok) {
      throw await toHttpPaymentError("stripe", response);
    }

    let payload: StripeCheckoutSessionResponse;
    try {
      payload = (await response.json()) as StripeCheckoutSessionResponse;
    } catch (error) {
      throw new PaymentProviderError({
        provider: "stripe",
        code: "invalid_response",
        message: "Stripe returned a response that was not valid JSON",
        cause: error,
      });
    }

    if (!payload.id) {
      throw new PaymentProviderError({
        provider: "stripe",
        code: "invalid_response",
        message: "Stripe Checkout Session response did not include an id",
      });
    }

    return {
      status: "created",
      provider: "stripe",
      externalId: payload.id,
      clientSecret: null,
      redirectUrl: payload.url ?? null,
      amountInCents: payload.amount_total ?? order.totalInCents,
      currency: (payload.currency ?? order.currency).toUpperCase(),
      providerStatus: payload.status ?? payload.payment_status ?? "unknown",
      raw: payload as Record<string, unknown>,
    };
  }
}

export const stripeAdapter = new StripeAdapter();
