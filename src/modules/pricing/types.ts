import { z } from "zod";

export const CurrencyCodeSchema = z.enum(["USD", "MXN", "EUR", "CAD"]);
export type CurrencyCode = z.infer<typeof CurrencyCodeSchema>;

export interface Money {
  amountInCents: number;
  currency: CurrencyCode;
}

export interface DiscountRule {
  type: "fixed" | "percentage_bps";
  value: number; // minor units if fixed, basis points (100 bps = 1%) if percentage
}

export interface PriceBreakdown {
  subtotalInCents: number;
  discountInCents: number;
  taxableSubtotalInCents: number;
  taxInCents: number;
  shippingInCents: number;
  totalInCents: number;
  currency: CurrencyCode;
}
