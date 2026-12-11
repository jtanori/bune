"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import { cartService } from "@/modules/cart/service";
import { SelectedOptionsInputSchema, type SelectedOptionsInput } from "@/modules/catalog/types";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { inventoryService } from "@/modules/inventory/service";
import { StockBelowReservedError, StockOutOfRangeError } from "@/modules/inventory/types";
import { paymentService } from "@/modules/payments/service";
import type { PaymentProviderName } from "@/modules/payments/types";
import { siteUrl } from "@/modules/seo/site-url";
import { createCheckoutSession } from "@/modules/checkout/service";
import { requireCheckoutConsent } from "@/modules/compliance/consent";
import {
  ORDER_PROOF_COOKIE,
  appendProofCookie,
  issueOrderProof,
} from "@/modules/orders/order-proof";

const CART_COOKIE_NAME = "commerce_guest_session";

async function getOrCreateSessionId(): Promise<string> {
  const cookieStore = await cookies();
  let session = cookieStore.get(CART_COOKIE_NAME)?.value;
  if (!session) {
    // Cryptographically random: the guest-cart possession model relies on the
    // session id being unguessable. (Pre-existing cookie values in the older
    // `guest_<timestamp>_<rand>` format keep resolving — lookup is by value.)
    session = `guest_${randomUUID()}`;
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

export type CheckoutPaymentStatus = "session_created" | "not_configured" | "already_settled";

export interface CheckoutActionResult {
  orderNumber: string;
  redirectUrl: string | null;
  paymentStatus: CheckoutPaymentStatus;
  provider: PaymentProviderName;
}

export async function checkoutAction(formData: FormData): Promise<CheckoutActionResult> {
  const consent = requireCheckoutConsent({
    acceptTerms: formData.get("acceptTerms") === "on",
    acceptPrivacy: formData.get("acceptPrivacy") === "on",
  });
  const sessionId = await getOrCreateSessionId();

  // ISS-180 / ACCOUNT-AUDIT U-C01: this action never passed `userId`, so a
  // signed-in buyer's web order was written with user_id = NULL. It never
  // appeared in their account, and the ownership check ISS-181 adds would have
  // classified them as a guest and hidden their own order from them.
  //
  // Identity is read from the session only. No `userId` form field is consulted
  // anywhere below: accepting one would turn an identity fix into an
  // impersonation hole (ACCT-AC-05).
  //
  // The cart stays session-scoped on purpose. Every cart action (add, update,
  // remove) resolves the cart from the cookie session, so making checkout use
  // the user cart alone would empty a signed-in buyer's basket at the last
  // step. Unifying carts on user identity is a separate change with its own
  // migration for existing guest carts.
  const buyer = await getCurrentUser();
  const cartId = await cartService.getOrCreateGuestCart(sessionId);

  const email = String(formData.get("email") || "");
  const fullName = String(formData.get("fullName") || "");
  const line1 = String(formData.get("line1") || "");
  const city = String(formData.get("city") || "");
  const state = String(formData.get("state") || "");
  const postalCode = String(formData.get("postalCode") || "");
  const country = String(formData.get("country") || "US")
    .toUpperCase()
    .substring(0, 2);

  // Shared with POST /api/v1/checkout: the service owns the ISS-105 retry,
  // compensation, and deterministic unconfigured-flow rules. The action keeps
  // only the cookie-cart plumbing and the post-mutation revalidation.
  const result = await createCheckoutSession({
    ...consent,
    cartId,
    // Keep guestEmail even when signed in: the payment provider and the
    // confirmation email both read `customerEmail` from `order.guestEmail`
    // (checkout/service.ts:195), so dropping it would send a receipt to
    // `null`. Identity and contact address are different questions — `userId`
    // answers "whose order is this", `guestEmail` answers "where does the
    // receipt go".
    guestEmail: email,
    userId: buyer?.id,
    shippingAddress: { fullName, line1, city, state, postalCode, country },
    billingAddress: { fullName, line1, city, state, postalCode, country },
    // Shipping/tax are server-side policy applied inside createCheckoutSession.
    paymentProvider: resolveCheckoutProvider(formData),
    locale: await getLocale(),
    baseUrl: siteUrl(),
  });

  // ISS-181: remember that *this browser* placed this order, so the
  // confirmation page can be shown without asking the buyer to re-type their
  // email, and without leaving the page readable by anyone who guesses an
  // order number. Signed with a server secret and bound to the order id.
  const cookieStore = await cookies();
  cookieStore.set(
    ORDER_PROOF_COOKIE,
    appendProofCookie(cookieStore.get(ORDER_PROOF_COOKIE)?.value, issueOrderProof(result.orderId)),
    {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      // Long enough for the link in a confirmation email to keep working.
      maxAge: 60 * 60 * 24 * 180,
    },
  );

  revalidatePath("/[locale]/cart", "page");
  revalidatePath("/[locale]", "layout");

  return {
    orderNumber: result.orderNumber,
    redirectUrl: result.redirectUrl,
    paymentStatus: result.paymentStatus,
    provider: result.provider,
  };
}

export async function adjustInventoryAction(formData: FormData) {
  // A bare `throw` in a server action surfaces to the user as a 500 with a
  // stack trace — not a permission error. The pages that render this form
  // already guard themselves, so reaching here unauthenticated means a stale
  // tab or a crafted POST; either way the honest answer is a redirect, not a
  // crash.
  const locale = String(formData.get("locale") || "en");
  const user = await getCurrentUser();
  if (!user || !can(user.role, "inventory:manage")) {
    redirect(`/${locale}/login`);
  }

  const variantId = String(formData.get("variantId") || "");
  // Read the field the forms actually submit. The dashboard used to send
  // "delta" while this read "adjustment", so every adjust from the first
  // screen an operator sees threw "Invalid variant or adjustment value"
  // (DASHBOARD-AUDIT C-01). A comment here so the two names cannot drift
  // silently again.
  const rawAdjustment = formData.get("adjustment");
  const adjustment = Number.parseInt(String(rawAdjustment ?? ""), 10);

  if (!variantId || !Number.isFinite(adjustment)) {
    redirect(`/${locale}/admin/inventory?error=invalid_adjustment`);
  }

  let updated;
  try {
    updated = await inventoryService.adjustStock(variantId, adjustment);
  } catch (error) {
    if (error instanceof StockBelowReservedError) {
      redirect(`/${locale}/admin/inventory?error=stock_below_reserved`);
    }
    if (error instanceof StockOutOfRangeError) {
      redirect(`/${locale}/admin/inventory?error=stock_out_of_range`);
    }
    throw error;
  }
  if (!updated) {
    // adjustStock returns null when the variant has no inventory row; that is
    // a real miss, not a silent no-op.
    redirect(`/${locale}/admin/inventory?error=unknown_variant`);
  }

  revalidatePath("/[locale]/admin/inventory", "page");
  // The dashboard shows the same figures, so both must be revalidated or the
  // operator sees the old number and assumes the adjust failed.
  revalidatePath("/[locale]/admin", "page");
}
