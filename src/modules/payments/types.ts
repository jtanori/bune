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

export interface PaymentProviderAdapter {
  readonly name: PaymentProviderName;
  verifyWebhookSignature(rawBody: string, signatureHeader: string, secret?: string): boolean;
  parseWebhookEvent(rawBody: string, signatureHeader: string, secret?: string): ParsedWebhookEvent;
}
