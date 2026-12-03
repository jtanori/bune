import crypto from "node:crypto";
import {
  ParsedWebhookEvent,
  PaymentIntentResult,
  PaymentOrderInput,
  PaymentProviderAdapter,
  PaymentProviderError,
  requireIdempotencyKey,
  toHttpPaymentError,
  toNetworkPaymentError,
} from "./types";

const STRIPE_PAYMENT_INTENTS_URL = "https://api.stripe.com/v1/payment_intents";
const PROVIDER_TIMEOUT_MS = 30_000;

interface StripePaymentIntentResponse {
  id?: string;
  client_secret?: string | null;
  status?: string;
  amount?: number;
  currency?: string;
}

export class StripeAdapter implements PaymentProviderAdapter {
  readonly name = "stripe" as const;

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
    toleranceSeconds = 300
  ): boolean {
    if (!signatureHeader || !rawBody) return false;

    const parts = signatureHeader.split(",").reduce((acc, item) => {
      const [key, val] = item.trim().split("=");
      if (key && val) acc[key] = val;
      return acc;
    }, {} as Record<string, string>);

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
        Buffer.from(expectedSignature, "hex")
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
    secret = process.env.STRIPE_WEBHOOK_SECRET || "whsec_default_dev_secret"
  ): ParsedWebhookEvent {
    if (!this.verifyWebhookSignature(rawBody, signatureHeader, secret)) {
      throw new Error("Invalid Stripe webhook signature");
    }

    const event = JSON.parse(rawBody) as {
      id: string;
      type: string;
      data: {
        object: {
          id: string;
          amount?: number;
          amount_received?: number;
          currency?: string;
          metadata?: Record<string, string>;
          client_reference_id?: string;
        };
      };
    };

    const obj = event.data.object;
    const orderId =
      obj.metadata?.orderId ||
      obj.metadata?.order_id ||
      obj.client_reference_id;

    if (!orderId) {
      throw new Error(`Stripe event ${event.id} does not contain an orderId in metadata`);
    }

    let status: ParsedWebhookEvent["status"] = "pending";
    if (
      event.type === "payment_intent.succeeded" ||
      event.type === "checkout.session.completed"
    ) {
      status = "succeeded";
    } else if (
      event.type === "payment_intent.payment_failed" ||
      event.type === "charge.failed"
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
      amountInCents: obj.amount_received ?? obj.amount ?? 0,
      currency: (obj.currency ?? "USD").toUpperCase(),
      status,
      rawPayload: event as unknown as Record<string, unknown>,
    };
  }

  /**
   * Creates a Stripe PaymentIntent through the REST API using native fetch.
   * Missing credentials report `not_configured`; configured providers fail
   * closed with a structured PaymentProviderError on transport/HTTP errors.
   */
  async createPaymentIntent(
    order: PaymentOrderInput,
    idempotencyKey: string
  ): Promise<PaymentIntentResult> {
    const apiKey = process.env.STRIPE_SECRET_KEY?.trim();
    if (!apiKey) {
      return { status: "not_configured", provider: "stripe" };
    }

    requireIdempotencyKey("stripe", idempotencyKey);

    const form = new URLSearchParams();
    form.set("amount", String(order.totalInCents));
    form.set("currency", order.currency.toLowerCase());
    form.set("automatic_payment_methods[enabled]", "true");
    form.set("metadata[orderId]", order.id);
    form.set("metadata[orderNumber]", order.orderNumber);
    if (order.customerEmail) form.set("receipt_email", order.customerEmail);

    let response: Response;
    try {
      response = await fetch(STRIPE_PAYMENT_INTENTS_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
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

    let payload: StripePaymentIntentResponse;
    try {
      payload = (await response.json()) as StripePaymentIntentResponse;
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
        message: "Stripe PaymentIntent response did not include an id",
      });
    }

    return {
      status: "created",
      provider: "stripe",
      externalId: payload.id,
      clientSecret: payload.client_secret ?? null,
      redirectUrl: null,
      amountInCents: payload.amount ?? order.totalInCents,
      currency: (payload.currency ?? order.currency).toUpperCase(),
      providerStatus: payload.status ?? "unknown",
      raw: payload as Record<string, unknown>,
    };
  }
}

export const stripeAdapter = new StripeAdapter();
