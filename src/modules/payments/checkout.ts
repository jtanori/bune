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
 *
 * This key identifies one checkout *attempt*. It is deliberately not reused as
 * the provider idempotency key: a definitive failure needs a fresh attempt,
 * while an ambiguous failure must keep reusing the same provider session.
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

/**
 * Provider idempotency is scoped per order, so retrying a `pending_payment`
 * order reuses its original Stripe session/Conekta order. A fresh order after a
 * definitive failure gets a fresh provider key.
 */
export function providerIdempotencyKey(orderId: string): string {
  return `checkout_${orderId}`;
}

/**
 * Derives the next order attempt key after a cancelled order. Keying off the
 * cancelled order id keeps concurrent retries idempotent: both derive the same
 * next key and the UNIQUE `orders.idempotency_key` constraint picks a winner.
 */
export function nextOrderAttemptKey(baseKey: string, cancelledOrderId: string): string {
  return `${baseKey}_r_${cancelledOrderId}`;
}

export type CheckoutReplayAction =
  | "settled"
  | "create_session"
  | "retry_new_order";

/**
 * A cancelled order is a failed checkout attempt, not a settled one. It must not
 * be replayed forever: clearing the cart and retrying should create a new order.
 */
export function planCheckoutReplay(status: string): CheckoutReplayAction {
  if (status === "cancelled") return "retry_new_order";
  if (status === "pending_payment") return "create_session";
  return "settled";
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

/**
 * Translation-key suffixes (within the `Checkout` catalog namespace) for each
 * checkout payment failure code. The catalogs themselves stay owned by the UI
 * layer; this map pins the code→key contract so unit tests can verify the keys
 * exist in every message catalog.
 */
export const CHECKOUT_FAILURE_TRANSLATION_KEYS: Record<CheckoutPaymentErrorCode, string> = {
  payment_not_configured: "paymentNotConfigured",
  payment_failed: "paymentFailed",
  payment_pending: "paymentPending",
};

/** Structural subset of `CheckoutActionResult` the navigation planner consumes. */
export interface CheckoutNavigationResult {
  orderNumber: string;
  redirectUrl: string | null;
  paymentStatus: string;
}

export type CheckoutNavigationPlan =
  | { kind: "provider_redirect"; url: string }
  | {
      kind: "order_confirmation";
      orderNumber: string;
      placed: boolean;
      notice: CheckoutPaymentErrorCode | null;
    }
  | { kind: "payment_error"; code: CheckoutPaymentErrorCode }
  | { kind: "rethrow"; error: unknown };

/**
 * Resolves a checkout outcome — the returned `CheckoutActionResult` or a thrown
 * error — into a single navigation decision (ISS-105 client half). Pure: the
 * page performs the redirects.
 *
 * - `CheckoutPaymentError` → re-render `/checkout?payment=<code>` so the page
 *   shows the translated `Checkout.payment*` error state.
 * - Created provider session with a `redirectUrl` → hand the buyer to the
 *   Stripe/Conekta hosted payment page.
 * - `session_created` **without** a `redirectUrl` (degenerate provider response):
 *   the order exists but the buyer could not be sent for payment, so it routes
 *   to order confirmation *without* `placed=1` — never a claimed payment
 *   hand-off.
 * - `not_configured` → the deterministic flow: order confirmation with
 *   `placed=1` plus the `payment_not_configured` notice for the order page.
 * - Anything else (`already_settled`) → plain placed confirmation.
 * - Non-payment errors are rethrown unchanged for the framework error boundary.
 */
export function planCheckoutNavigation(
  outcome: { result: CheckoutNavigationResult } | { error: unknown }
): CheckoutNavigationPlan {
  if ("error" in outcome) {
    if (outcome.error instanceof CheckoutPaymentError) {
      return { kind: "payment_error", code: outcome.error.code };
    }
    return { kind: "rethrow", error: outcome.error };
  }

  const { result } = outcome;
  if (result.redirectUrl) {
    return { kind: "provider_redirect", url: result.redirectUrl };
  }
  if (result.paymentStatus === "session_created") {
    return {
      kind: "order_confirmation",
      orderNumber: result.orderNumber,
      placed: false,
      notice: null,
    };
  }
  if (result.paymentStatus === "not_configured") {
    return {
      kind: "order_confirmation",
      orderNumber: result.orderNumber,
      placed: true,
      notice: "payment_not_configured",
    };
  }
  return {
    kind: "order_confirmation",
    orderNumber: result.orderNumber,
    placed: true,
    notice: null,
  };
}
