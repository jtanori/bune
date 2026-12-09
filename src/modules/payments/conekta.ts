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

const CONEKTA_ORDERS_URL = "https://api.conekta.io/orders";
const PROVIDER_TIMEOUT_MS = 30_000;

interface ConektaOrderResponse {
  id?: string;
  amount?: number;
  currency?: string;
  payment_status?: string;
  checkout?: { url?: string | null } | null;
}

/**
 * Resolves the Conekta webhook verification secret (ISS-122).
 *
 * Precedence: the documented `CONEKTA_WEBHOOK_SECRET` (the variable named by
 * `.env.example` and CI) wins; `CONEKTA_SECRET_KEY` remains a legacy fallback
 * for existing deployments; the dev-only default applies only when neither is
 * set. Evaluated at call time so tests can stub the environment per case.
 */
function resolveWebhookSecret(): string {
  return (
    process.env.CONEKTA_WEBHOOK_SECRET?.trim() ||
    process.env.CONEKTA_SECRET_KEY?.trim() ||
    "key_default_dev_secret"
  );
}

export class ConektaAdapter implements PaymentProviderAdapter {
  readonly name = "conekta" as const;

  isConfigured(): boolean {
    return Boolean(process.env.CONEKTA_PRIVATE_KEY?.trim());
  }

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
    secret = resolveWebhookSecret(),
  ): boolean {
    if (!signatureHeader || !rawBody) return false;

    const computed = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");

    try {
      return crypto.timingSafeEqual(
        Buffer.from(computed, "hex"),
        Buffer.from(signatureHeader.trim(), "hex"),
      );
    } catch {
      return false;
    }
  }

  parseWebhookEvent(
    rawBody: string,
    signatureHeader: string,
    secret = resolveWebhookSecret(),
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
          currency?: string;
          metadata?: Record<string, string>;
        };
      };
    };

    const obj = event.data.object;
    const orderId = obj.metadata?.orderId || obj.metadata?.order_id;

    if (!orderId) {
      throw new WebhookValidationError();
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

  /**
   * Creates a Conekta order with a hosted-payment checkout through the REST API.
   * Missing credentials report `not_configured`; configured providers fail
   * closed with a structured PaymentProviderError on transport/HTTP errors.
   */
  async createPaymentSession(
    order: PaymentOrderInput,
    idempotencyKey: string,
  ): Promise<PaymentSessionResult> {
    const apiKey = process.env.CONEKTA_PRIVATE_KEY?.trim();
    if (!apiKey) {
      return { status: "not_configured", provider: "conekta" };
    }

    requireIdempotencyKey("conekta", idempotencyKey);

    const lineItems =
      order.items && order.items.length > 0
        ? order.items.map((item) => ({
            name: item.title,
            unit_price: item.unitPriceInCents,
            quantity: item.quantity,
          }))
        : [
            {
              name: `Order ${order.orderNumber}`,
              unit_price: order.totalInCents,
              quantity: 1,
            },
          ];

    const customerInfo: Record<string, string> = {
      name: order.customerName?.trim() || "Customer",
    };
    if (order.customerEmail) customerInfo.email = order.customerEmail;

    const payload = {
      currency: order.currency.toUpperCase(),
      customer_info: customerInfo,
      line_items: lineItems,
      metadata: {
        orderId: order.id,
        orderNumber: order.orderNumber,
      },
      checkout: {
        type: "HostedPayment",
        allowed_payment_methods: ["card", "cash", "bank_transfer"],
        ...(order.successUrl ? { success_url: order.successUrl } : {}),
        ...(order.cancelUrl ? { failure_url: order.cancelUrl } : {}),
      },
    };

    let response: Response;
    try {
      response = await fetch(CONEKTA_ORDERS_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/vnd.conekta-v2.1.0+json",
          "Content-Type": "application/json",
          "Accept-Language": "en",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });
    } catch (error) {
      throw toNetworkPaymentError("conekta", error);
    }

    if (!response.ok) {
      throw await toHttpPaymentError("conekta", response);
    }

    let body: ConektaOrderResponse;
    try {
      body = (await response.json()) as ConektaOrderResponse;
    } catch (error) {
      throw new PaymentProviderError({
        provider: "conekta",
        code: "invalid_response",
        message: "Conekta returned a response that was not valid JSON",
        cause: error,
      });
    }

    if (!body.id) {
      throw new PaymentProviderError({
        provider: "conekta",
        code: "invalid_response",
        message: "Conekta order response did not include an id",
      });
    }

    return {
      status: "created",
      provider: "conekta",
      externalId: body.id,
      clientSecret: null,
      redirectUrl: body.checkout?.url ?? null,
      amountInCents: body.amount ?? order.totalInCents,
      currency: (body.currency ?? order.currency).toUpperCase(),
      providerStatus: body.payment_status ?? "unknown",
      raw: body as Record<string, unknown>,
    };
  }
}

export const conektaAdapter = new ConektaAdapter();
