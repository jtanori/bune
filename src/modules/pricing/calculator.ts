import { CurrencyCode, DiscountRule, PriceBreakdown } from "./types";

/**
 * Calculates line item total in integer minor units.
 */
export function calculateLineItemTotal(
  unitPriceInCents: number,
  quantity: number
): number {
  if (unitPriceInCents < 0 || quantity < 0) {
    throw new Error("Unit price and quantity must be non-negative integers.");
  }
  return Math.round(unitPriceInCents * quantity);
}

/**
 * Applies a discount rule to a subtotal in integer minor units.
 */
export function applyDiscount(
  subtotalInCents: number,
  rule?: DiscountRule
): number {
  if (!rule || subtotalInCents <= 0) return 0;

  if (rule.type === "fixed") {
    return Math.min(subtotalInCents, Math.max(0, Math.round(rule.value)));
  }

  if (rule.type === "percentage_bps") {
    // 10000 bps = 100%
    const bps = Math.max(0, Math.min(10000, rule.value));
    return Math.round((subtotalInCents * bps) / 10000);
  }

  return 0;
}

/**
 * Computes full order financial breakdown using integer arithmetic.
 * Never uses floating-point monetary operations.
 */
export function calculateOrderTotals(params: {
  items: Array<{ unitPriceInCents: number; quantity: number }>;
  shippingInCents?: number;
  taxRateBps?: number; // e.g. 1600 for 16% IVA, 825 for 8.25% sales tax
  discountRule?: DiscountRule;
  currency?: CurrencyCode;
}): PriceBreakdown {
  const currency = params.currency ?? "USD";
  const shippingInCents = Math.max(0, Math.round(params.shippingInCents ?? 0));
  const taxRateBps = Math.max(0, Math.round(params.taxRateBps ?? 0));

  const subtotalInCents = params.items.reduce(
    (sum, item) => sum + calculateLineItemTotal(item.unitPriceInCents, item.quantity),
    0
  );

  const discountInCents = applyDiscount(subtotalInCents, params.discountRule);
  const taxableSubtotalInCents = Math.max(0, subtotalInCents - discountInCents);

  // Tax = round((taxableSubtotal * taxRateBps) / 10000)
  const taxInCents = Math.round((taxableSubtotalInCents * taxRateBps) / 10000);

  const totalInCents = taxableSubtotalInCents + taxInCents + shippingInCents;

  return {
    subtotalInCents,
    discountInCents,
    taxableSubtotalInCents,
    taxInCents,
    shippingInCents,
    totalInCents,
    currency,
  };
}

/**
 * Formats integer minor units to human-readable currency string.
 */
export function formatMoney(
  amountInCents: number,
  currency: CurrencyCode = "USD",
  locale = "en-US"
): string {
  const amount = amountInCents / 100;
  const safeLocale = typeof locale === "string" && locale.trim() ? locale.trim() : "en-US";
  const safeCurrency = /^[A-Za-z]{3}$/.test(currency ?? "") ? currency.toUpperCase() : "USD";
  try {
    return new Intl.NumberFormat(safeLocale, {
      style: "currency",
      currency: safeCurrency,
    }).format(amount);
  } catch {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
  }
}

/**
 * Sale-price predicate (ISS-113): true only when a strictly higher compare-at
 * ("was") price exists. Display-only — checkout and providers always charge
 * `priceInCents`; a compare-at equal to or below the current price is not a sale.
 */
export function isOnSale(
  priceInCents: number,
  compareAtPriceInCents?: number | null
): boolean {
  return (
    typeof compareAtPriceInCents === "number" &&
    Number.isFinite(compareAtPriceInCents) &&
    compareAtPriceInCents > priceInCents
  );
}
