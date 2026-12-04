import { z } from "zod";
import { cartService } from "@/modules/cart/service";
import { orderService } from "@/modules/orders/service";
import { paymentService } from "@/modules/payments/service";
import {
  CheckoutPaymentError,
  checkoutErrorForPaymentFailure,
  nextOrderAttemptKey,
  paymentFailureDisposition,
  planCheckoutReplay,
  providerIdempotencyKey,
  stableCheckoutIdempotencyKey,
} from "@/modules/payments/checkout";
import {
  PaymentProviderError,
  type PaymentOrderInput,
  type PaymentProviderName,
  type PaymentSessionResult,
} from "@/modules/payments/types";
import { AddressSchema, type AddressInput } from "@/modules/orders/types";
import { routing } from "@/i18n/routing";

/** Fresh order attempts allowed for one submit after cancelled replays. */
const MAX_CHECKOUT_ATTEMPTS = 3;

/**
 * Server-side checkout pricing policy (single source of truth for both the
 * storefront action and the headless API). These are store-policy constants,
 * never client input: an API caller must not be able to zero out tax or
 * shipping by omitting or overriding them in the request body.
 */
export const CHECKOUT_SHIPPING_IN_CENTS = 500;
export const CHECKOUT_TAX_RATE_BPS = 1600;

export const ApiCheckoutSchema = z.object({
  guestEmail: z.string().email().optional(),
  shippingAddress: AddressSchema,
  billingAddress: AddressSchema.optional(),
  paymentProvider: z.enum(["stripe", "conekta"]).optional(),
  // Shipping and tax are server-side policy (CHECKOUT_* constants above); they
  // are deliberately NOT part of the request contract.
  locale: z
    .string()
    .min(2)
    .max(10)
    .refine(
      (value) => (routing.locales as readonly string[]).includes(value),
      `Unsupported locale; expected one of: ${routing.locales.join(", ")}`,
    )
    .default("en"),
});

export type ApiCheckoutRequest = z.infer<typeof ApiCheckoutSchema>;

export interface CheckoutSessionInput extends ApiCheckoutRequest {
  cartId: string;
  userId?: string;
  baseUrl: string;
}

export type CheckoutSessionStatus = "session_created" | "not_configured" | "already_settled";

export interface CheckoutSessionResult {
  orderNumber: string;
  orderId: string;
  redirectUrl: string | null;
  paymentStatus: CheckoutSessionStatus;
  provider: PaymentProviderName;
}

function resolveProvider(requested?: PaymentProviderName): PaymentProviderName {
  if (requested) return requested;
  if (paymentService.isConfigured("stripe")) return "stripe";
  if (paymentService.isConfigured("conekta")) return "conekta";
  return "stripe";
}

/**
 * Single checkout orchestration shared by the HTTP API (and, after Stream A's
 * `actions/commerce.ts` ownership window closes, by the storefront action too).
 *
 * The storefront `checkoutAction` currently keeps its own copy of this flow
 * because that file is owned by the parallel Stream-A agent for ISS-114. The
 * API path is the source of truth for the headless contract and preserves the
 * same invariants:
 *   - deterministic `not_configured` flow with no outbound provider call
 *   - cancelled orders retry with a fresh order key
 *   - definitive provider failures cancel/release; ambiguous ones keep pending
 *   - the cart is cleared only after an order/session outcome is reached
 */
export async function createCheckoutSession(
  input: CheckoutSessionInput,
): Promise<CheckoutSessionResult> {
  const cart = await cartService.getCart(input.cartId);
  if (!cart || cart.items.length === 0) {
    throw new Error("Cart is empty or not found.");
  }

  const provider = resolveProvider(input.paymentProvider);
  const providerConfigured = paymentService.isConfigured(provider);
  const baseKey = stableCheckoutIdempotencyKey(
    input.cartId,
    cart.items.map((item) => ({ id: item.id, quantity: item.quantity })),
  );

  const shippingAddress: AddressInput = input.shippingAddress;
  const billingAddress: AddressInput = input.billingAddress ?? shippingAddress;

  const checkoutInput = {
    cartId: input.cartId,
    userId: input.userId,
    guestEmail: input.guestEmail,
    shippingAddress,
    billingAddress,
    // Server-side policy — never client input (see CHECKOUT_* constants).
    shippingInCents: CHECKOUT_SHIPPING_IN_CENTS,
    taxRateBps: CHECKOUT_TAX_RATE_BPS,
    // Clearing is deferred until a payment session exists (or the deterministic
    // unconfigured flow completes), keeping definitive failures retryable.
    clearCart: false,
  };

  let order = await orderService.checkout({ ...checkoutInput, idempotencyKey: baseKey });

  for (let attempt = 0; planCheckoutReplay(order.status) === "retry_new_order"; attempt += 1) {
    if (attempt >= MAX_CHECKOUT_ATTEMPTS) {
      throw new CheckoutPaymentError("payment_failed", provider);
    }

    const latest = await orderService.getLatestOrderByIdempotencyPrefix(baseKey);
    if (latest && latest.status !== "cancelled") {
      order = latest;
      break;
    }

    const cancelledOrderId = latest?.id ?? order.id;
    order = await orderService.checkout({
      ...checkoutInput,
      idempotencyKey: nextOrderAttemptKey(baseKey, cancelledOrderId),
    });
  }

  const replayAction = planCheckoutReplay(order.status);
  if (replayAction === "retry_new_order") {
    throw new CheckoutPaymentError("payment_failed", provider);
  }

  if (replayAction === "settled") {
    return {
      orderNumber: order.orderNumber,
      orderId: order.id,
      redirectUrl: null,
      paymentStatus: "already_settled",
      provider,
    };
  }

  if (!providerConfigured) {
    await cartService.clearCart(input.cartId);
    return {
      orderNumber: order.orderNumber,
      orderId: order.id,
      redirectUrl: null,
      paymentStatus: "not_configured",
      provider,
    };
  }

  const fullOrder = await orderService.getOrderById(order.id);
  if (!fullOrder) {
    throw new Error("Failed to load the created order for payment.");
  }

  const shipping = fullOrder.addresses.find((address) => address.type === "shipping");
  const paymentOrder: PaymentOrderInput = {
    id: order.id,
    orderNumber: order.orderNumber,
    totalInCents: order.totalInCents,
    currency: order.currency,
    customerEmail: order.guestEmail ?? null,
    customerName: shipping?.fullName ?? null,
    items: fullOrder.items.map((item) => ({
      title: item.productTitle,
      unitPriceInCents: item.unitPriceInCents,
      quantity: item.quantity,
    })),
    successUrl: `${input.baseUrl}/${input.locale}/orders/${order.orderNumber}?placed=1`,
    cancelUrl: `${input.baseUrl}/${input.locale}/checkout`,
  };

  let paymentSession: PaymentSessionResult;
  try {
    paymentSession = await paymentService.createPaymentSession(
      provider,
      paymentOrder,
      providerIdempotencyKey(order.id),
    );
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      if (paymentFailureDisposition(error) === "cancel_and_release") {
        const cancelled = await orderService.cancelPendingOrderAndReleaseStock(order.id);
        if (!cancelled) {
          const current = await orderService.getOrderById(order.id);
          if (current && planCheckoutReplay(current.status) === "settled") {
            return {
              orderNumber: current.orderNumber,
              orderId: current.id,
              redirectUrl: null,
              paymentStatus: "already_settled",
              provider,
            };
          }
        }
      }
      throw checkoutErrorForPaymentFailure(error);
    }
    throw error;
  }

  if (paymentSession.status === "not_configured") {
    await cartService.clearCart(input.cartId);
    return {
      orderNumber: order.orderNumber,
      orderId: order.id,
      redirectUrl: null,
      paymentStatus: "not_configured",
      provider,
    };
  }

  await paymentService.persistPaymentSession({
    orderId: order.id,
    provider,
    session: paymentSession,
  });

  await cartService.clearCart(input.cartId);

  return {
    orderNumber: order.orderNumber,
    orderId: order.id,
    redirectUrl: paymentSession.redirectUrl,
    paymentStatus: "session_created",
    provider,
  };
}
