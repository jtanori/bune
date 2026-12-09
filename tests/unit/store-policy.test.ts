import { describe, expect, it } from "vitest";
import { freeShippingProgress, shippingForSubtotal, storePolicy } from "@/config/policy";

describe("store shipping policy", () => {
  it("charges standard shipping below the free threshold and zero at/above it", () => {
    expect(shippingForSubtotal(storePolicy.shipping.freeThresholdInCents - 1)).toBe(
      storePolicy.shipping.standardInCents,
    );
    expect(shippingForSubtotal(storePolicy.shipping.freeThresholdInCents)).toBe(0);
    expect(shippingForSubtotal(storePolicy.shipping.freeThresholdInCents + 1)).toBe(0);
  });

  it("does not let negative or non-finite input produce a negative charge", () => {
    expect(shippingForSubtotal(-1)).toBe(storePolicy.shipping.standardInCents);
    expect(shippingForSubtotal(Number.NaN)).toBe(storePolicy.shipping.standardInCents);
  });

  it("reports the same threshold the cart drawer and promo copy use", () => {
    const empty = freeShippingProgress(0);
    expect(empty.thresholdInCents).toBe(storePolicy.shipping.freeThresholdInCents);
    expect(empty.amountLeftInCents).toBe(storePolicy.shipping.freeThresholdInCents);
    expect(empty.percent).toBe(0);

    const half = freeShippingProgress(storePolicy.shipping.freeThresholdInCents / 2);
    expect(half.amountLeftInCents).toBe(storePolicy.shipping.freeThresholdInCents / 2);
    expect(half.percent).toBe(50);

    const reached = freeShippingProgress(storePolicy.shipping.freeThresholdInCents);
    expect(reached.amountLeftInCents).toBe(0);
    expect(reached.percent).toBe(100);
  });
});
