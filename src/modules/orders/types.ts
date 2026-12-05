import { z } from "zod";

export const AddressSchema = z.object({
  fullName: z.string().min(1).max(255),
  line1: z.string().min(1).max(255),
  line2: z.string().max(255).optional(),
  city: z.string().min(1).max(100),
  state: z.string().min(1).max(100),
  postalCode: z.string().min(1).max(20),
  country: z.string().length(2), // ISO 2-letter country code
});

export const CheckoutInputSchema = z.object({
  cartId: z.string().uuid(),
  userId: z.string().uuid().optional(),
  guestEmail: z.string().email().optional(),
  idempotencyKey: z.string().min(10).max(255),
  shippingAddress: AddressSchema,
  billingAddress: AddressSchema,
  /** Internal server-resolved snapshot. Public checkout requires it upstream. */
  consent: z.object({
    privacyVersion: z.string().min(1).max(255),
    termsVersion: z.string().min(1).max(255),
    consentAcceptedAt: z.date(),
  }).optional(),
  shippingInCents: z.number().int().nonnegative().default(0),
  taxRateBps: z.number().int().nonnegative().default(0),
  /**
   * Checkout defers clearing until a payment session exists, so a definitive
   * provider failure can be retried with the same cart. Other callers keep the
   * legacy clear-on-order behavior by default.
   */
  clearCart: z.boolean().optional().default(true),
});

export type AddressInput = z.infer<typeof AddressSchema>;
export type CheckoutInput = z.input<typeof CheckoutInputSchema>;

export type OrderStatus =
  | "pending_payment"
  | "paid"
  | "processing"
  | "shipped"
  | "delivered"
  | "cancelled"
  | "refunded";
