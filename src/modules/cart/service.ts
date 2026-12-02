import { eq, and } from "drizzle-orm";
import { db } from "../../infrastructure/db/client";
import { carts, cartItems } from "../../infrastructure/db/schema";
import { inventoryService } from "../inventory/service";
import { InsufficientStockError } from "../inventory/types";
import { AddToCartInput, AddToCartSchema, CartSummary } from "./types";

export class CartService {
  async getOrCreateGuestCart(guestSessionId: string): Promise<string> {
    const [existing] = await db
      .select()
      .from(carts)
      .where(eq(carts.guestSessionId, guestSessionId))
      .limit(1);

    if (existing) return existing.id;

    const [created] = await db
      .insert(carts)
      .values({ guestSessionId })
      .returning();

    if (!created) throw new Error("Failed to create guest cart");

    return created.id;
  }

  async getOrCreateUserCart(userId: string): Promise<string> {
    const [existing] = await db
      .select()
      .from(carts)
      .where(eq(carts.userId, userId))
      .limit(1);

    if (existing) return existing.id;

    const [created] = await db.insert(carts).values({ userId }).returning();

    if (!created) throw new Error("Failed to create user cart");

    return created.id;
  }

  async getCart(cartId: string): Promise<CartSummary | null> {
    const cart = await db.query.carts.findFirst({
      where: (c, { eq }) => eq(c.id, cartId),
      with: {
        items: {
          with: {
            variant: {
              with: {
                product: true,
                inventoryLevel: true,
              },
            },
          },
        },
      },
    });

    if (!cart) return null;

    let subtotalInCents = 0;
    let itemCount = 0;

    const items = cart.items.map((item) => {
      const unitPriceInCents = item.variant.priceInCents;
      const totalPriceInCents = unitPriceInCents * item.quantity;
      const availableStock = item.variant.inventoryLevel?.availableStock ?? 0;

      subtotalInCents += totalPriceInCents;
      itemCount += item.quantity;

      return {
        id: item.id,
        variantId: item.variantId,
        quantity: item.quantity,
        productTitle: item.variant.product.title,
        variantName: item.variant.name,
        sku: item.variant.sku,
        unitPriceInCents,
        totalPriceInCents,
        currency: item.variant.currency,
        availableStock,
      };
    });

    return {
      id: cart.id,
      userId: cart.userId,
      guestSessionId: cart.guestSessionId,
      items,
      itemCount,
      subtotalInCents,
      currency: cart.currency,
    };
  }

  async addItem(cartId: string, rawInput: AddToCartInput) {
    const input = AddToCartSchema.parse(rawInput);

    // Validate inventory availability
    const stock = await inventoryService.getStock(input.variantId);
    const available = stock?.availableStock ?? 0;

    const [existingItem] = await db
      .select()
      .from(cartItems)
      .where(
        and(eq(cartItems.cartId, cartId), eq(cartItems.variantId, input.variantId))
      )
      .limit(1);

    const targetQuantity = (existingItem?.quantity ?? 0) + input.quantity;

    if (targetQuantity > available) {
      throw new InsufficientStockError(input.variantId, targetQuantity, available);
    }

    if (existingItem) {
      await db
        .update(cartItems)
        .set({ quantity: targetQuantity, updatedAt: new Date() })
        .where(eq(cartItems.id, existingItem.id));
    } else {
      await db.insert(cartItems).values({
        cartId,
        variantId: input.variantId,
        quantity: input.quantity,
      });
    }

    return this.getCart(cartId);
  }

  async updateItemQuantity(cartId: string, itemId: string, quantity: number) {
    if (quantity <= 0) {
      await db.delete(cartItems).where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)));
      return this.getCart(cartId);
    }

    const [item] = await db
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)))
      .limit(1);

    if (!item) return null;

    const stock = await inventoryService.getStock(item.variantId);
    const available = stock?.availableStock ?? 0;

    if (quantity > available) {
      throw new InsufficientStockError(item.variantId, quantity, available);
    }

    await db
      .update(cartItems)
      .set({ quantity, updatedAt: new Date() })
      .where(eq(cartItems.id, itemId));

    return this.getCart(cartId);
  }

  async removeItem(cartId: string, itemId: string) {
    await db
      .delete(cartItems)
      .where(and(eq(cartItems.id, itemId), eq(cartItems.cartId, cartId)));
    return this.getCart(cartId);
  }

  async clearCart(cartId: string) {
    await db.delete(cartItems).where(eq(cartItems.cartId, cartId));
  }

  /**
   * Merges guest cart items into authenticated user cart upon login.
   * Resolves item collisions by adding quantities, clamped to available stock.
   */
  async mergeGuestCart(guestSessionId: string, userId: string) {
    const [guestCart] = await db
      .select()
      .from(carts)
      .where(eq(carts.guestSessionId, guestSessionId))
      .limit(1);

    if (!guestCart) return this.getOrCreateUserCart(userId);

    const userCartId = await this.getOrCreateUserCart(userId);

    const guestItems = await db
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, guestCart.id));

    for (const gItem of guestItems) {
      const stock = await inventoryService.getStock(gItem.variantId);
      const available = stock?.availableStock ?? 0;

      const [existingUserItem] = await db
        .select()
        .from(cartItems)
        .where(
          and(
            eq(cartItems.cartId, userCartId),
            eq(cartItems.variantId, gItem.variantId)
          )
        )
        .limit(1);

      if (existingUserItem) {
        const combined = Math.min(available, existingUserItem.quantity + gItem.quantity);
        await db
          .update(cartItems)
          .set({ quantity: Math.max(1, combined), updatedAt: new Date() })
          .where(eq(cartItems.id, existingUserItem.id));
      } else {
        const initialQty = Math.min(available, gItem.quantity);
        if (initialQty > 0) {
          await db.insert(cartItems).values({
            cartId: userCartId,
            variantId: gItem.variantId,
            quantity: initialQty,
          });
        }
      }
    }

    // Clean up guest cart
    await db.delete(carts).where(eq(carts.id, guestCart.id));

    return userCartId;
  }
}

export const cartService = new CartService();
