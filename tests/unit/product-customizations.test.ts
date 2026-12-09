import { describe, it, expect } from "vitest";
import {
  InvalidOptionSelectionError,
  computeOptionsDeltaInCents,
  normalizeSelections,
  resolveSelections,
  stableSelectionsKey,
} from "../../src/modules/catalog/customizations";
import type { OptionDefinition } from "../../src/modules/catalog/types";
import { calculateOrderTotals } from "../../src/modules/pricing/calculator";

const engravingId = "11111111-1111-4111-8111-111111111111";
const giftWrapId = "22222222-2222-4222-8222-222222222222";
const giftNoneId = "33333333-3333-4333-8333-333333333333";
const giftPremiumId = "44444444-4444-4444-8444-444444444444";
const foreignValueId = "55555555-5555-4555-8555-555555555555";

const definitions: OptionDefinition[] = [
  {
    id: engravingId,
    name: "Engraving",
    type: "text",
    required: true,
    values: [],
  },
  {
    id: giftWrapId,
    name: "Gift wrap",
    type: "select",
    required: false,
    values: [
      { id: giftNoneId, value: "None", priceDeltaInCents: 0 },
      { id: giftPremiumId, value: "Premium box", priceDeltaInCents: 500 },
    ],
  },
];

describe("ISS-115 purchase-time customizations: selection validation", () => {
  it("normalizes valid selections and trims free text", () => {
    const normalized = normalizeSelections(definitions, {
      [engravingId]: { text: "  A.G.  " },
      [giftWrapId]: { valueId: giftPremiumId },
    });

    expect(normalized).toEqual({
      [engravingId]: { text: "A.G." },
      [giftWrapId]: { valueId: giftPremiumId },
    });
  });

  it("rejects a missing required option", () => {
    expect(() =>
      normalizeSelections(definitions, { [giftWrapId]: { valueId: giftNoneId } }),
    ).toThrow(InvalidOptionSelectionError);

    try {
      normalizeSelections(definitions, { [giftWrapId]: { valueId: giftNoneId } });
    } catch (error) {
      expect((error as InvalidOptionSelectionError).code).toBe("MISSING_REQUIRED");
    }
  });

  it("rejects selections referencing unknown options", () => {
    expect(() =>
      normalizeSelections(definitions, {
        [engravingId]: { text: "OK" },
        [foreignValueId]: { valueId: giftNoneId },
      }),
    ).toThrow(/does not belong to this product/);
  });

  it("rejects value ids that do not belong to their option", () => {
    expect(() =>
      normalizeSelections(definitions, {
        [engravingId]: { text: "OK" },
        [giftWrapId]: { valueId: foreignValueId },
      }),
    ).toThrow(/does not belong to option/);
  });

  it("rejects free text on non-text options and value ids on text options", () => {
    expect(() =>
      normalizeSelections(definitions, {
        [engravingId]: { text: "OK" },
        [giftWrapId]: { text: "not allowed" },
      }),
    ).toThrow(/does not accept free text/);

    expect(() =>
      normalizeSelections(definitions, {
        [engravingId]: { valueId: giftNoneId },
      }),
    ).toThrow(/does not accept value selections/);
  });

  it("rejects empty and oversized custom text", () => {
    expect(() => normalizeSelections(definitions, { [engravingId]: { text: "   " } })).toThrow(
      /1-200 characters/,
    );

    expect(() =>
      normalizeSelections(definitions, { [engravingId]: { text: "x".repeat(201) } }),
    ).toThrow(/1-200 characters/);
  });
});

describe("ISS-115 purchase-time customizations: server-side resolution", () => {
  it("resolves labels and deltas from definitions only, in option order", () => {
    const resolved = resolveSelections(definitions, {
      [giftWrapId]: { valueId: giftPremiumId },
      [engravingId]: { text: "To A.G." },
    });

    // Output order follows the definitions, not the input object order.
    expect(resolved).toEqual([
      {
        optionId: engravingId,
        optionName: "Engraving",
        valueType: "text",
        text: "To A.G.",
        priceDeltaInCents: 0,
      },
      {
        optionId: giftWrapId,
        optionName: "Gift wrap",
        valueType: "select",
        valueLabel: "Premium box",
        priceDeltaInCents: 500,
      },
    ]);

    expect(computeOptionsDeltaInCents(resolved)).toBe(500);
  });

  it("skips selections whose definition no longer exists (defensive read path)", () => {
    const resolved = resolveSelections(definitions, {
      [engravingId]: { text: "OK" },
      [foreignValueId]: { valueId: giftNoneId },
    });

    expect(resolved).toHaveLength(1);
    expect(resolved[0]?.optionId).toBe(engravingId);
  });

  it("prices order totals with server-computed deltas baked into the unit price", () => {
    const resolved = resolveSelections(definitions, {
      [engravingId]: { text: "OK" },
      [giftWrapId]: { valueId: giftPremiumId },
    });
    const delta = computeOptionsDeltaInCents(resolved);

    // Checkout passes base + delta as the authoritative unit price.
    const totals = calculateOrderTotals({
      items: [{ unitPriceInCents: 5900 + delta, quantity: 2 }],
      shippingInCents: 1000,
      taxRateBps: 1600,
      currency: "USD",
    });

    expect(totals.subtotalInCents).toBe(12800); // (5900 + 500) * 2
    expect(totals.taxInCents).toBe(2048); // 16% of 12800
    expect(totals.totalInCents).toBe(15848);
  });
});

describe("ISS-115 purchase-time customizations: cart line merging key", () => {
  it("is insensitive to key order but sensitive to selection content", () => {
    const a = stableSelectionsKey({
      [engravingId]: { text: "A" },
      [giftWrapId]: { valueId: giftPremiumId },
    });
    const b = stableSelectionsKey({
      [giftWrapId]: { valueId: giftPremiumId },
      [engravingId]: { text: "A" },
    });
    const c = stableSelectionsKey({
      [engravingId]: { text: "B" },
      [giftWrapId]: { valueId: giftPremiumId },
    });
    const empty = stableSelectionsKey({});

    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(empty).not.toBe(a);
  });
});
