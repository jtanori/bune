import { randomUUID } from "node:crypto";
import type { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/infrastructure/db/client";
import { carts } from "@/infrastructure/db/schema";
import { cartService } from "@/modules/cart/service";
import { ApiError } from "./http";
import type { ApiUser } from "./auth";

export const CART_COOKIE_NAME = "commerce_guest_session";
export const CART_ID_HEADER = "x-cart-id";

const CartIdSchema = z.string().uuid();

/**
 * Resolves the cart for an API request:
 *   authenticated user  -> their persistent cart
 *   `X-Cart-Id` header  -> that cart (possession-based, same model as the cookie)
 *   guest cart cookie   -> the cookie-backed guest cart
 *   no identifier       -> a fresh anonymous cart id
 *
 * The cart id is always returned to the caller in the response body and in the
 * `X-Cart-Id` response header, so cross-origin SPAs never need third-party
 * cookies.
 */
export async function resolveCartId(
  request: NextRequest,
  user: ApiUser | null,
  options: { create?: boolean } = {},
): Promise<string | null> {
  const create = options.create ?? true;

  if (user) {
    return cartService.getOrCreateUserCart(user.id);
  }

  const headerCartId = request.headers.get(CART_ID_HEADER);
  if (headerCartId) {
    const parsed = CartIdSchema.safeParse(headerCartId.trim());
    if (!parsed.success) {
      throw new ApiError(400, "invalid_cart_id", "X-Cart-Id must be a UUID");
    }
    const [existing] = await db
      .select({ id: carts.id, userId: carts.userId })
      .from(carts)
      .where(eq(carts.id, parsed.data))
      .limit(1);
    if (existing) {
      // At this point the caller is unauthenticated (authenticated calls return
      // their own cart above), so a user-owned cart is never accessible by
      // possession alone.
      if (existing.userId) {
        throw new ApiError(404, "cart_not_found", "No cart exists for the supplied X-Cart-Id");
      }
      return existing.id;
    }
    if (!create) return null;
    throw new ApiError(404, "cart_not_found", "No cart exists for the supplied X-Cart-Id");
  }

  const cookieSession = request.cookies.get(CART_COOKIE_NAME)?.value;
  if (cookieSession) {
    return cartService.getOrCreateGuestCart(cookieSession);
  }

  if (!create) return null;
  return cartService.getOrCreateGuestCart(`api_${randomUUID()}`);
}

export function cartResponseHeaders(cartId: string): Record<string, string> {
  return { "X-Cart-Id": cartId };
}
