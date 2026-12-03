import { createHash } from "node:crypto";
import {
  PaymentProviderError,
  type PaymentProviderName,
} from "./types";

export type CheckoutPaymentErrorCode =
  | "payment_not_configured"
  | "payment_failed"
  | "payment_pending";

const CHECKOUT_MESSAGE_KEYS: Record<CheckoutPaymentErrorCode, string> = {
  payment_not_configured: "Checkout.paymentNotConfigured",
  payment_failed: "Checkout.paymentFailed",
  payment_pending: "Checkout.paymentPending",
};

/**
 * Checkout-facing payment failure. The message key is resolved by the UI layer;
 * catalogs are intentionally not edited by the payments module.
 */
export class CheckoutPaymentError extends Error {
  readonly code: CheckoutPaymentErrorCode;
  readonly messageKey: string;
  readonly provider: PaymentProviderName | undefined;
  readonly retryable: boolean;

  constructor(
    code: CheckoutPaymentErrorCode,
    provider?: PaymentProviderName,
    cause?: unknown
  ) {
    const messageKey = CHECKOUT_MESSAGE_KEYS[code];
    super(messageKey, cause !== undefined ? { cause } : undefined);
    this.name = "CheckoutPaymentError";
    this.code = code;
    this.messageKey = messageKey;
    this.provider = provider;
    this.retryable = code === "payment_pending";
  }
}

/**
 * Stable across retries for the same cart contents. Changing a line quantity or
 * adding/removing an item intentionally produces a new key and a new order.
 */
export function stableCheckoutIdempotencyKey(
  cartId: string,
  items: Array<{ id: string; quantity: number }>
): string {
  const state = items
    .map((item) => `${item.id}:${item.quantity}`)
    .sort()
    .join("|");
  return `checkout_${createHash("sha256").update(`${cartId}|${state}`).digest("hex")}`;
}

/** Fails before order creation/reservation when the chosen provider has no key. */
export function assertProviderConfigured(
  provider: PaymentProviderName,
  configured: boolean
): void {
  if (!configured) throw new CheckoutPaymentError("payment_not_configured", provider);
}

export type PaymentFailureDisposition = "cancel_and_release" | "keep_pending";

/**
 * Ambiguous provider outcomes keep the order and inventory reservation intact so
 * a webhook or idempotent retry can settle them. Only definitive client errors
 * cancel the order and release stock.
 */
export function paymentFailureDisposition(
  error: PaymentProviderError
): PaymentFailureDisposition {
  return error.retryable ? "keep_pending" : "cancel_and_release";
}

export function checkoutErrorForPaymentFailure(
  error: PaymentProviderError
): CheckoutPaymentError {
  return new CheckoutPaymentError(
    error.retryable ? "payment_pending" : "payment_failed",
    error.provider,
    error
  );
}
