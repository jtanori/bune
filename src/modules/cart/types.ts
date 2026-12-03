import { z } from "zod";
import {
  SelectedOptionsInputSchema,
  type ResolvedSelectedOption,
} from "../catalog/types";

export const AddToCartSchema = z.object({
  variantId: z.string().uuid(),
  quantity: z.number().int().positive().default(1),
  /**
   * Purchase-time customization references (ISS-115), keyed by option id.
   * Validated server-side against product_options/product_option_values;
   * price deltas are never accepted from client input.
   */
  selectedOptions: SelectedOptionsInputSchema.default({}),
});

export type AddToCartInput = z.input<typeof AddToCartSchema>;

export interface CartItemDetail {
  id: string;
  variantId: string;
  quantity: number;
  productTitle: string;
  variantName: string;
  sku: string;
  /** Variant base price; customization deltas are additive (see below). */
  unitPriceInCents: number;
  /** Charged line total: (base + per-unit deltas) * quantity (ISS-115). */
  totalPriceInCents: number;
  /** Server-resolved customizations, ordered by option sort order (ISS-115). */
  selectedOptions: ResolvedSelectedOption[];
  /** Sum of server-computed per-unit price deltas from selectedOptions. */
  optionsDeltaInCents: number;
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
