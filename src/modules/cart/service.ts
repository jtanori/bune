import { eq, and } from "drizzle-orm";
import { db } from "../../infrastructure/db/client";
import { carts, cartItems } from "../../infrastructure/db/schema";
import { inventoryService } from "../inventory/service";
import { InsufficientStockError } from "../inventory/types";
import { catalogService } from "../catalog/service";
import {
  computeOptionsDeltaInCents,
  normalizeSelections,
  resolveSelections,
  stableSelectionsKey,
} from "../catalog/customizations";
import type { OptionDefinition, ProductOptionType } from "../catalog/types";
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
                product: {
                  with: {
                    // Purchase-time customization definitions (ISS-115),
                    // resolved server-side; client input never carries prices.
                    options: {
                      orderBy: (o, { asc }) => [asc(o.sortOrder)],
                      with: {
                        values: {
                          orderBy: (v, { asc }) => [asc(v.sortOrder)],
                        },
                      },
                    },
                  },
                },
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

      const definitions: OptionDefinition[] = (item.variant.product.options ?? []).map(
        (option) => ({
          id: option.id,
          name: option.name,
          type: option.type as ProductOptionType,
          required: option.required,
          values: option.values.map((value) => ({
            id: value.id,
            value: value.value,
            priceDeltaInCents: value.priceDeltaInCents,
          })),
        })
      );
      const selectedOptions = resolveSelections(definitions, item.selectedOptions ?? {});
      const optionsDeltaInCents = computeOptionsDeltaInCents(selectedOptions);
      // Charged line total includes server-computed customization deltas, so
      // subtotal === sum(totalPriceInCents) and checkout snapshots stay
      // consistent with order_items (unit * quantity === total).
      const totalPriceInCents =
        (unitPriceInCents + optionsDeltaInCents) * item.quantity;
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
        selectedOptions,
        optionsDeltaInCents,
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

    // Purchase-time customizations (ISS-115): validate selections against the
    // variant's product option definitions. Money rule: deltas are resolved
    // from product_option_values only — client input carries references/text.
    const variant = await db.query.productVariants.findFirst({
      where: (v, { eq }) => eq(v.id, input.variantId),
      columns: { productId: true },
    });
    if (!variant) throw new Error("Variant not found");

    const definitions = await catalogService.loadOptionDefinitions(variant.productId);
    const selectedOptions = normalizeSelections(definitions, input.selectedOptions);

    // Validate inventory availability. Multiple lines may reference the same
    // variant (distinct customization selections), so the stock check covers
    // the variant's total quantity in this cart.
    const stock = await inventoryService.getStock(input.variantId);
    const available = stock?.availableStock ?? 0;

    const variantLines = await db
      .select()
      .from(cartItems)
      .where(
        and(eq(cartItems.cartId, cartId), eq(cartItems.variantId, input.variantId))
      );

    const variantTotal = variantLines.reduce((sum, line) => sum + line.quantity, 0);
    const targetQuantity = variantTotal + input.quantity;

    if (targetQuantity > available) {
      throw new InsufficientStockError(input.variantId, targetQuantity, available);
    }

    // Same variant + identical (normalized) selections merge into one line;
    // different selections are distinct lines (documented in the ISS-115
    // spec — cart_items has no DB uniqueness on (cart_id, variant_id)).
    const inputKey = stableSelectionsKey(selectedOptions);
    const existingItem = variantLines.find(
      (line) => stableSelectionsKey(line.selectedOptions ?? {}) === inputKey
    );

    if (existingItem) {
      await db
        .update(cartItems)
        .set({ quantity: existingItem.quantity + input.quantity, updatedAt: new Date() })
        .where(eq(cartItems.id, existingItem.id));
    } else {
      await db.insert(cartItems).values({
        cartId,
        variantId: input.variantId,
        quantity: input.quantity,
        selectedOptions,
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
   * Lines merge when the variant AND the normalized customization selections
   * match (ISS-115); different selections stay distinct lines. Quantities are
   * clamped to available stock per variant across all merged lines.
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

    const userLines = await db
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, userCartId));

    // Running per-variant totals so the stock clamp accounts for every line
    // referencing the same variant (customization lines share a variant).
    const variantTotals = new Map<string, number>();
    for (const line of userLines) {
      variantTotals.set(line.variantId, (variantTotals.get(line.variantId) ?? 0) + line.quantity);
    }

    for (const gItem of guestItems) {
      const stock = await inventoryService.getStock(gItem.variantId);
      const available = stock?.availableStock ?? 0;

      const currentTotal = variantTotals.get(gItem.variantId) ?? 0;
      const addQuantity = Math.max(0, Math.min(available, currentTotal + gItem.quantity) - currentTotal);
      if (addQuantity === 0) continue;

      const guestKey = stableSelectionsKey(gItem.selectedOptions ?? {});
      const existingUserItem = userLines.find(
        (line) =>
          line.variantId === gItem.variantId &&
          stableSelectionsKey(line.selectedOptions ?? {}) === guestKey
      );

      if (existingUserItem) {
        existingUserItem.quantity += addQuantity;
        await db
          .update(cartItems)
          .set({ quantity: existingUserItem.quantity, updatedAt: new Date() })
          .where(eq(cartItems.id, existingUserItem.id));
      } else {
        const [inserted] = await db
          .insert(cartItems)
          .values({
            cartId: userCartId,
            variantId: gItem.variantId,
            quantity: addQuantity,
            selectedOptions: gItem.selectedOptions ?? {},
          })
          .returning();
        if (inserted) userLines.push(inserted);
      }

      variantTotals.set(gItem.variantId, currentTotal + addQuantity);
    }

    // Clean up guest cart
    await db.delete(carts).where(eq(carts.id, guestCart.id));

    return userCartId;
  }
}

export const cartService = new CartService();
