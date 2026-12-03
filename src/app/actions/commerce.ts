"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { getLocale } from "next-intl/server";
import { cartService } from "@/modules/cart/service";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { orderService } from "@/modules/orders/service";
import { inventoryService } from "@/modules/inventory/service";
import { paymentService } from "@/modules/payments/service";
import {
  assertProviderConfigured,
  checkoutErrorForPaymentFailure,
  CheckoutPaymentError,
  paymentFailureDisposition,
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

  if (!variantId) throw new Error("Variant ID is required");

  const sessionId = await getOrCreateSessionId();
  const cartId = await cartService.getOrCreateGuestCart(sessionId);

  await cartService.addItem(cartId, { variantId, quantity });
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
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

async function cancelOrderAndReleaseStock(
  orderId: string,
  items: Array<{ variantId: string; quantity: number }>
): Promise<void> {
  await orderService.updateOrderStatus(orderId, "cancelled");
  await inventoryService.releaseReservation(items);
}

export async function checkoutAction(
  formData: FormData
): Promise<{ orderNumber: string; redirectUrl: string | null }> {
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
  assertProviderConfigured(provider, paymentService.isConfigured(provider));

  const idempotencyKey = stableCheckoutIdempotencyKey(
    cartId,
    cart.items.map((item) => ({ id: item.id, quantity: item.quantity }))
  );

  const order = await orderService.checkout({
    cartId,
    guestEmail: email,
    idempotencyKey,
    shippingAddress: { fullName, line1, city, state, postalCode, country },
    billingAddress: { fullName, line1, city, state, postalCode, country },
    shippingInCents: 500,
    taxRateBps: 1600,
  });

  // A paid/cancelled order is a retry of an already-settled checkout. Do not
  // create a second session for it.
  if (order.status === "paid") {
    return { orderNumber: order.orderNumber, redirectUrl: null };
  }
  if (order.status === "cancelled") {
    throw new CheckoutPaymentError("payment_failed", provider);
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
      idempotencyKey
    );
  } catch (error) {
    if (error instanceof PaymentProviderError) {
      if (paymentFailureDisposition(error) === "cancel_and_release") {
        await cancelOrderAndReleaseStock(
          order.id,
          cart.items.map((item) => ({ variantId: item.variantId, quantity: item.quantity }))
        );
      }
      throw checkoutErrorForPaymentFailure(error);
    }
    throw error;
  }

  if (paymentSession.status === "not_configured") {
    await cancelOrderAndReleaseStock(
      order.id,
      cart.items.map((item) => ({ variantId: item.variantId, quantity: item.quantity }))
    );
    throw new CheckoutPaymentError("payment_not_configured", provider);
  }

  await paymentService.persistPaymentSession({
    orderId: order.id,
    provider,
    session: paymentSession,
  });

  await cartService.clearCart(cartId);
  revalidatePath("/[locale]/cart", "page");
  revalidatePath("/[locale]", "layout");

  return { orderNumber: order.orderNumber, redirectUrl: paymentSession.redirectUrl };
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
