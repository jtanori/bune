"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { cartService } from "@/modules/cart/service";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { orderService } from "@/modules/orders/service";
import { inventoryService } from "@/modules/inventory/service";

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

export async function checkoutAction(formData: FormData): Promise<{ orderNumber: string }> {
  const sessionId = await getOrCreateSessionId();
  const cartId = await cartService.getOrCreateGuestCart(sessionId);

  const email = formData.get("email") as string;
  const fullName = formData.get("fullName") as string;
  const line1 = formData.get("line1") as string;
  const city = formData.get("city") as string;
  const state = formData.get("state") as string;
  const postalCode = formData.get("postalCode") as string;
  const country = ((formData.get("country") as string) || "US").toUpperCase().substring(0, 2);

  const idempotencyKey = `idem_${Date.now()}_${Math.random().toString(36).substring(2, 10)}`;

  const order = await orderService.checkout({
    cartId,
    guestEmail: email,
    idempotencyKey,
    shippingAddress: { fullName, line1, city, state, postalCode, country },
    billingAddress: { fullName, line1, city, state, postalCode, country },
    shippingInCents: 500,
    taxRateBps: 1600,
  });

  await cartService.clearCart(cartId);
  revalidatePath("/[locale]/cart", "page");
  revalidatePath("/[locale]", "layout");

  return { orderNumber: order.orderNumber };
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
