import crypto from "node:crypto";
import { ParsedWebhookEvent, PaymentProviderAdapter } from "./types";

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
}

export const stripeAdapter = new StripeAdapter();
