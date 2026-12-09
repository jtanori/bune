/** A verified webhook with invalid signature or malformed payload, safe to reject. */
export class WebhookValidationError extends Error {
  constructor() {
    super("Invalid webhook");
    this.name = "WebhookValidationError";
  }
}

export type PaymentProviderName = "stripe" | "conekta";

export type PaymentStatus = "pending" | "succeeded" | "failed" | "refunded";

export interface ParsedWebhookEvent {
  provider: PaymentProviderName;
  eventId: string;
  eventType: string;
  orderId: string;
  externalPaymentId: string;
  amountInCents: number;
  currency: string;
  status: PaymentStatus;
  rawPayload: Record<string, unknown>;
}

/**
 * Minimal order projection required to open an outbound payment session.
 * Deliberately independent of the database row so adapters can be unit-tested
 * without a database connection.
 */
export interface PaymentOrderInput {
  id: string;
  orderNumber: string;
  totalInCents: number;
  currency: string;
  customerEmail?: string | null;
  customerName?: string | null;
  items?: PaymentOrderItem[];
  /** Provider-hosted success URL (Stripe Checkout / Conekta hosted checkout). */
  successUrl?: string;
  /** Provider-hosted cancel/failure URL. */
  cancelUrl?: string;
}

export interface PaymentOrderItem {
  title: string;
  unitPriceInCents: number;
  quantity: number;
}

export interface PaymentSessionCreated {
  status: "created";
  provider: PaymentProviderName;
  /** Provider-side session/order identifier. */
  externalId: string;
  /** Reserved for providers that return a client secret; null for redirect flows. */
  clientSecret: string | null;
  /** Hosted-checkout URL. */
  redirectUrl: string | null;
  amountInCents: number;
  currency: string;
  providerStatus: string;
  raw: Record<string, unknown>;
}

export interface PaymentSessionNotConfigured {
  status: "not_configured";
  provider: PaymentProviderName;
}

export type PaymentSessionResult = PaymentSessionCreated | PaymentSessionNotConfigured;

/**
 * Structured provider failure. Configured providers fail closed: callers get a
 * typed error instead of a silent fallback to a test/deterministic provider.
 */
export class PaymentProviderError extends Error {
  readonly provider: PaymentProviderName;
  readonly code: string;
  readonly statusCode: number | undefined;
  readonly retryable: boolean;

  constructor(params: {
    message: string;
    provider: PaymentProviderName;
    code: string;
    statusCode?: number;
    retryable?: boolean;
    cause?: unknown;
  }) {
    super(params.message, params.cause !== undefined ? { cause: params.cause } : undefined);
    this.name = "PaymentProviderError";
    this.provider = params.provider;
    this.code = params.code;
    this.statusCode = params.statusCode;
    this.retryable = params.retryable ?? false;
  }
}

export function requireIdempotencyKey(provider: PaymentProviderName, idempotencyKey: string): void {
  if (!idempotencyKey.trim()) {
    throw new PaymentProviderError({
      provider,
      code: "invalid_idempotency_key",
      message: `${provider} createPaymentSession requires a non-empty idempotency key`,
    });
  }
}

export function toNetworkPaymentError(
  provider: PaymentProviderName,
  error: unknown,
): PaymentProviderError {
  const name =
    error && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name ?? "")
      : "";
  const timedOut = name === "TimeoutError" || name === "AbortError";

  return new PaymentProviderError({
    provider,
    code: timedOut ? "timeout" : "network_error",
    message: timedOut
      ? `${provider} request timed out before a response was received`
      : `${provider} request failed before a response was received`,
    retryable: true,
    cause: error,
  });
}

function extractErrorMessage(payload: unknown): string | null {
  if (typeof payload === "string") return payload.trim() || null;
  if (!payload || typeof payload !== "object") return null;

  const record = payload as Record<string, unknown>;
  for (const key of ["message", "error_description", "detail"]) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value;
  }

  if (record.error) {
    const nested = extractErrorMessage(record.error);
    if (nested) return nested;
  }

  if (Array.isArray(record.details)) {
    for (const detail of record.details) {
      const nested = extractErrorMessage(detail);
      if (nested) return nested;
    }
  }

  return null;
}

export async function toHttpPaymentError(
  provider: PaymentProviderName,
  response: Response,
): Promise<PaymentProviderError> {
  const bodyText = await response.text().catch(() => "");
  let detail: string | null = null;

  if (bodyText) {
    try {
      detail = extractErrorMessage(JSON.parse(bodyText));
    } catch {
      detail = bodyText.slice(0, 500);
    }
  }

  return new PaymentProviderError({
    provider,
    code: `http_${response.status}`,
    statusCode: response.status,
    retryable: response.status >= 500 || response.status === 429,
    message: `${provider} request failed with HTTP ${response.status}${detail ? `: ${detail}` : ""}`,
  });
}

export interface PaymentProviderAdapter {
  readonly name: PaymentProviderName;
  isConfigured(): boolean;
  verifyWebhookSignature(rawBody: string, signatureHeader: string, secret?: string): boolean;
  parseWebhookEvent(rawBody: string, signatureHeader: string, secret?: string): ParsedWebhookEvent;
  createPaymentSession(
    order: PaymentOrderInput,
    idempotencyKey: string,
  ): Promise<PaymentSessionResult>;
}
