import { z } from "zod";
import { cartService } from "@/modules/cart/service";
import { AddToCartSchema } from "@/modules/cart/types";
import { toCartResponse } from "@/modules/api/projections";
import { ApiError, handleApi, json, parseJsonBody } from "../_lib/http";
import { resolveCartId, cartResponseHeaders } from "../_lib/cart";
import { resolveApiUser } from "../_lib/auth";

const UpdateItemSchema = z.object({
  itemId: z.string().uuid(),
  quantity: z.number().int().min(0).max(999),
});

const RemoveItemSchema = z.object({
  itemId: z.string().uuid().optional(),
  clear: z.boolean().optional(),
});

async function loadCart(cartId: string) {
  const cart = await cartService.getCart(cartId);
  if (!cart) {
    throw new ApiError(404, "cart_not_found", "Cart not found");
  }
  return cart;
}

export const GET = handleApi(async (request) => {
  const user = await resolveApiUser(request);
  const cartId = (await resolveCartId(request, user))!;
  const cart = await loadCart(cartId);
  return json({ data: toCartResponse(cart) }, { headers: cartResponseHeaders(cartId) });
});

export const POST = handleApi(async (request) => {
  const user = await resolveApiUser(request);
  const cartId = (await resolveCartId(request, user))!;
  const input = await parseJsonBody(request, AddToCartSchema);

  const cart = await cartService.addItem(cartId, input);
  if (!cart) {
    throw new ApiError(500, "cart_update_failed", "Cart could not be updated");
  }
  return json({ data: toCartResponse(cart) }, { headers: cartResponseHeaders(cartId) });
});

export const PATCH = handleApi(async (request) => {
  const user = await resolveApiUser(request);
  const cartId = (await resolveCartId(request, user))!;
  const input = await parseJsonBody(request, UpdateItemSchema);

  const cart = await cartService.updateItemQuantity(cartId, input.itemId, input.quantity);
  if (!cart) {
    throw new ApiError(404, "cart_item_not_found", "Cart item not found");
  }
  return json({ data: toCartResponse(cart) }, { headers: cartResponseHeaders(cartId) });
});

export const DELETE = handleApi(async (request) => {
  const user = await resolveApiUser(request);
  const cartId = (await resolveCartId(request, user))!;
  const input = await parseJsonBody(request, RemoveItemSchema);

  if (input.clear || !input.itemId) {
    await cartService.clearCart(cartId);
  } else {
    await cartService.removeItem(cartId, input.itemId);
  }

  const cart = await loadCart(cartId);
  return json({ data: toCartResponse(cart) }, { headers: cartResponseHeaders(cartId) });
});
