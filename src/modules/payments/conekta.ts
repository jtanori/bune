import crypto from "node:crypto";
import { ParsedWebhookEvent, PaymentProviderAdapter } from "./types";

export class ConektaAdapter implements PaymentProviderAdapter {
  readonly name = "conekta" as const;

  /**
   * Generates a Conekta digest signature for testing.
   */
  static generateSignatureHeader(rawBody: string, secret: string): string {
    return crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  }

  /**
   * Validates Conekta webhook digest or header signature.
   */
  verifyWebhookSignature(
    rawBody: string,
    signatureHeader: string,
    secret = process.env.CONEKTA_SECRET_KEY || "key_default_dev_secret"
  ): boolean {
    if (!signatureHeader || !rawBody) return false;

    const computed = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

    try {
      return crypto.timingSafeEqual(
        Buffer.from(computed, "hex"),
        Buffer.from(signatureHeader.trim(), "hex")
      );
    } catch {
      return false;
    }
  }

  parseWebhookEvent(
    rawBody: string,
    signatureHeader: string,
    secret = process.env.CONEKTA_SECRET_KEY || "key_default_dev_secret"
  ): ParsedWebhookEvent {
    if (!this.verifyWebhookSignature(rawBody, signatureHeader, secret)) {
      throw new Error("Invalid Conekta webhook signature");
    }

    const event = JSON.parse(rawBody) as {
      id: string;
      type: string;
      data: {
        object: {
          id: string;
          amount?: number;
          currency?: string;
          metadata?: Record<string, string>;
        };
      };
    };

    const obj = event.data.object;
    const orderId = obj.metadata?.orderId || obj.metadata?.order_id;

    if (!orderId) {
      throw new Error(`Conekta event ${event.id} does not contain an orderId in metadata`);
    }

    let status: ParsedWebhookEvent["status"] = "pending";
    if (event.type === "order.paid" || event.type === "charge.paid") {
      status = "succeeded";
    } else if (event.type === "order.canceled" || event.type === "order.expired") {
      status = "failed";
    }

    return {
      provider: "conekta",
      eventId: event.id,
      eventType: event.type,
      orderId,
      externalPaymentId: obj.id,
      amountInCents: obj.amount ?? 0,
      currency: (obj.currency ?? "MXN").toUpperCase(),
      status,
      rawPayload: event as unknown as Record<string, unknown>,
    };
  }
}

export const conektaAdapter = new ConektaAdapter();
