import { describe, it, expect } from "vitest";
import {
  calculateLineItemTotal,
  applyDiscount,
  calculateOrderTotals,
  formatMoney,
  isOnSale,
} from "../../src/modules/pricing/calculator";

describe("Pricing Engine (Integer Minor Units)", () => {
  it("calculates line item total accurately without float drift", () => {
    expect(calculateLineItemTotal(1999, 3)).toBe(5997);
    expect(calculateLineItemTotal(0, 5)).toBe(0);
    expect(calculateLineItemTotal(1000, 0)).toBe(0);
  });

  it("applies fixed minor unit discounts up to the subtotal cap", () => {
    expect(applyDiscount(5000, { type: "fixed", value: 1500 })).toBe(1500);
    // Cannot discount more than subtotal
    expect(applyDiscount(1000, { type: "fixed", value: 2500 })).toBe(1000);
  });

  it("applies basis points percentage discounts accurately", () => {
    // 20% discount = 2000 bps on $100.00 (10000 cents) -> $20.00 (2000 cents)
    expect(applyDiscount(10000, { type: "percentage_bps", value: 2000 })).toBe(2000);
    // 15% discount on $49.99 (4999 cents) -> round(4999 * 1500 / 10000) = 750 cents ($7.50)
    expect(applyDiscount(4999, { type: "percentage_bps", value: 1500 })).toBe(750);
  });

  it("calculates comprehensive order totals with discount, tax, and shipping", () => {
    const result = calculateOrderTotals({
      items: [
        { unitPriceInCents: 2500, quantity: 2 }, // 5000
        { unitPriceInCents: 1500, quantity: 1 }, // 1500 -> Subtotal = 6500
      ],
      discountRule: { type: "fixed", value: 1000 }, // Taxable = 5500
      taxRateBps: 1000, // 10% tax -> 550
      shippingInCents: 500, // 500 shipping
      currency: "USD",
    });

    expect(result.subtotalInCents).toBe(6500);
    expect(result.discountInCents).toBe(1000);
    expect(result.taxableSubtotalInCents).toBe(5500);
    expect(result.taxInCents).toBe(550);
    expect(result.shippingInCents).toBe(500);
    expect(result.totalInCents).toBe(6550);
  });

  it("formats currency minor units into formatted localized strings", () => {
    expect(formatMoney(1999, "USD", "en-US")).toBe("$19.99");
    expect(formatMoney(35000, "MXN", "es-MX")).toContain("350.00");
  });

  it("does not throw on missing or invalid locale/currency", () => {
    expect(() => formatMoney(1999, "USD", "")).not.toThrow();
    expect(formatMoney(1999, "USD", "")).toBe("$19.99");
    expect(() => formatMoney(1999, "us" as never, "en-US")).not.toThrow();
    expect(formatMoney(1999, "" as never, "en-US")).toBe("$19.99");
  });

  it("flags a sale only when the compare-at price is strictly higher (ISS-113)", () => {
    expect(isOnSale(12000, 15000)).toBe(true);
    expect(isOnSale(12000, 12000)).toBe(false); // equal is not a sale
    expect(isOnSale(12000, 9900)).toBe(false); // compare-at below price is not a sale
    expect(isOnSale(12000, null)).toBe(false);
    expect(isOnSale(12000, undefined)).toBe(false);
    expect(isOnSale(12000, Number.NaN)).toBe(false);
  });
});
