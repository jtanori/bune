"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { cartService } from "@/modules/cart/service";
import {
  SelectedOptionsInputSchema,
  type SelectedOptionsInput,
} from "@/modules/catalog/types";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { orderService } from "@/modules/orders/service";
import { inventoryService } from "@/modules/inventory/service";
import { paymentService } from "@/modules/payments/service";
import {
  checkoutErrorForPaymentFailure,
  CheckoutPaymentError,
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

const CART_COOKIE_NAME = "commerce_guest_session";

async function getOrCreateSessionId(): Promise<string> {
  const cookieStore = await cookies();
  let session = cookieStore.get(CART_COOKIE_NAME)?.value;
  if (!session) {
    session = `guest_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    cookieStore.set(CART_COOKIE_NAME, session, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      maxAge: 60 * 60 * 24 * 30, // 30 days
    });
  }
  return session;
}

export async function addToCartAction(formData: FormData) {
  const variantId = formData.get("variantId") as string;
  const quantity = parseInt((formData.get("quantity") as string) || "1", 10);
  const selectedOptionsRaw = formData.get("selectedOptions");

  if (!variantId) throw new Error("Variant ID is required");

  // Purchase-time customizations (ISS-115): the client sends only option-id
  // references / free text as JSON. Deltas and labels are resolved
  // server-side in cartService.addItem — never from this payload.
  let selectedOptions: SelectedOptionsInput = {};
  if (typeof selectedOptionsRaw === "string" && selectedOptionsRaw.trim().length > 0) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(selectedOptionsRaw);
    } catch {
      throw new Error("selectedOptions must be a JSON object");
    }
    selectedOptions = SelectedOptionsInputSchema.parse(parsedJson);
  }

  const sessionId = await getOrCreateSessionId();
  const cartId = await cartService.getOrCreateGuestCart(sessionId);

  await cartService.addItem(cartId, { variantId, quantity, selectedOptions });
  revalidatePath("/[locale]/cart", "page");
  revalidatePath("/[locale]", "layout");
}

export async function updateCartItemAction(formData: FormData) {
  const itemId = formData.get("itemId") as string;
  const quantity = parseInt(formData.get("quantity") as string, 10);

  const sessionId = await getOrCreateSessionId();
  const cartId = await cartService.getOrCreateGuestCart(sessionId);

  await cartService.updateItemQuantity(cartId, itemId, quantity);
  revalidatePath("/[locale]/cart", "page");
}

export async function removeCartItemAction(formData: FormData) {
  const itemId = formData.get("itemId") as string;
  const sessionId = await getOrCreateSessionId();
  const cartId = await cartService.getOrCreateGuestCart(sessionId);

  await cartService.removeItem(cartId, itemId);
  revalidatePath("/[locale]/cart", "page");
}

function resolveCheckoutProvider(formData: FormData): PaymentProviderName {
  const requested = String(formData.get("paymentProvider") || "").toLowerCase();
  if (requested === "stripe" || requested === "conekta") return requested;
  if (paymentService.isConfigured("stripe")) return "stripe";
  if (paymentService.isConfigured("conekta")) return "conekta";
  return "stripe";
}

function siteUrl(): string {
  const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  return (configured || "http://localhost:3000").replace(/\/+$/, "");
}

/** Fresh order attempts allowed for one submit after cancelled replays. */
const MAX_CHECKOUT_ATTEMPTS = 3;

export type CheckoutPaymentStatus =
  | "session_created"
  | "not_configured"
  | "already_settled";

export interface CheckoutActionResult {
  orderNumber: string;
  redirectUrl: string | null;
  paymentStatus: CheckoutPaymentStatus;
  provider: PaymentProviderName;
}

export async function checkoutAction(formData: FormData): Promise<CheckoutActionResult> {
  const sessionId = await getOrCreateSessionId();
  const cartId = await cartService.getOrCreateGuestCart(sessionId);

  const email = formData.get("email") as string;
  const fullName = formData.get("fullName") as string;
  const line1 = formData.get("line1") as string;
  const city = formData.get("city") as string;
  const state = formData.get("state") as string;
  const postalCode = formData.get("postalCode") as string;
  const country = ((formData.get("country") as string) || "US").toUpperCase().substring(0, 2);

  const cart = await cartService.getCart(cartId);
  if (!cart || cart.items.length === 0) {
    throw new Error("Cart is empty or not found.");
  }

  const provider = resolveCheckoutProvider(formData);
  const providerConfigured = paymentService.isConfigured(provider);

  const baseKey = stableCheckoutIdempotencyKey(
    cartId,
    cart.items.map((item) => ({ id: item.id, quantity: item.quantity }))
  );

  const checkoutInput = {
    cartId,
    guestEmail: email,
    shippingAddress: { fullName, line1, city, state, postalCode, country },
    billingAddress: { fullName, line1, city, state, postalCode, country },
    shippingInCents: 500,
    taxRateBps: 1600,
    // The cart is cleared only once a session exists (or the deterministic
    // unconfigured flow completes), so a definitive failure stays retryable.
    clearCart: false,
  };

  let order = await orderService.checkout({ ...checkoutInput, idempotencyKey: baseKey });

  // A cancelled order is a failed attempt, not a settled checkout: retry with a
  // fresh order instead of replaying the cancellation forever.
  for (
    let attempt = 0;
    planCheckoutReplay(order.status) === "retry_new_order";
    attempt += 1
  ) {
    if (attempt >= MAX_CHECKOUT_ATTEMPTS) {
      throw new CheckoutPaymentError("payment_failed", provider);
    }

    const latest = await orderService.getLatestOrderByIdempotencyPrefix(baseKey);
    if (latest && latest.status !== "cancelled") {
      // A concurrent submit already advanced this cart; follow its order.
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
      redirectUrl: null,
      paymentStatus: "already_settled",
      provider,
    };
  }

  // AC-3: an unconfigured environment keeps the deterministic flow. The order is
  // recorded as pending_payment and no provider request is attempted.
  if (!providerConfigured) {
    await cartService.clearCart(cartId);
    revalidatePath("/[locale]/cart", "page");
    revalidatePath("/[locale]", "layout");

    return {
      orderNumber: order.orderNumber,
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
  const locale = await getLocale();
  const baseUrl = siteUrl();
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
    successUrl: `${baseUrl}/${locale}/orders/${order.orderNumber}?placed=1`,
    cancelUrl: `${baseUrl}/${locale}/checkout`,
  };

  let paymentSession: PaymentSessionResult;
  try {
    paymentSession = await paymentService.createPaymentSession(
      provider,
      paymentOrder,
      providerIdempotencyKey(order.id)
    );
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      if (paymentFailureDisposition(error) === "cancel_and_release") {
        const cancelled = await orderService.cancelPendingOrderAndReleaseStock(order.id);
        if (!cancelled) {
          // A webhook settled the order before compensation ran; never report a
          // definitive failure for an order that is already paid.
          const current = await orderService.getOrderById(order.id);
          if (current && planCheckoutReplay(current.status) === "settled") {
            return {
              orderNumber: current.orderNumber,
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

  // The adapter can still report no configuration if the environment changed
  // mid-request. Keep the deterministic flow rather than cancelling the order.
  if (paymentSession.status === "not_configured") {
    await cartService.clearCart(cartId);
    revalidatePath("/[locale]/cart", "page");
    revalidatePath("/[locale]", "layout");

    return {
      orderNumber: order.orderNumber,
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

  await cartService.clearCart(cartId);
  revalidatePath("/[locale]/cart", "page");
  revalidatePath("/[locale]", "layout");

  return {
    orderNumber: order.orderNumber,
    redirectUrl: paymentSession.redirectUrl,
    paymentStatus: "session_created",
    provider,
  };
}

export async function adjustInventoryAction(formData: FormData) {
  const variantId = formData.get("variantId") as string;
  const adjustment = parseInt(formData.get("adjustment") as string, 10);

  const user = await getCurrentUser();
  if (!user || !can(user.role, "inventory:manage")) {
    throw new Error("Forbidden: inventory:manage required");
  }

  if (!variantId || Number.isNaN(adjustment)) {
    throw new Error("Invalid variant or adjustment value");
  }

  await inventoryService.adjustStock(variantId, adjustment);
  revalidatePath("/[locale]/admin/inventory", "page");
}
