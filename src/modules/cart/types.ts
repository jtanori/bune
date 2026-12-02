import { z } from "zod";

export const AddToCartSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().positive().default(1),
});

export type AddToCartInput = z.input<typeof AddToCartSchema>;

export interface CartItemDetail {
  id: string;
  variantId: string;
  quantity: number;
  productTitle: string;
  variantName: string;
  sku: string;
  unitPriceInCents: number;
  totalPriceInCents: number;
  currency: string;
  availableStock: number;
}

export interface CartSummary {
  id: string;
  userId: string | null;
  guestSessionId: string | null;
  items: CartItemDetail[];
  itemCount: number;
  subtotalInCents: number;
  currency: string;
}
