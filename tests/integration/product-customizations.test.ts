import { describe, it, expect, beforeAll } from "vitest";
import { catalogService } from "../../src/modules/catalog/service";
import { cartService } from "../../src/modules/cart/service";
import { orderService } from "../../src/modules/orders/service";
import { InvalidOptionSelectionError } from "../../src/modules/catalog/customizations";

/**
 * ISS-115 purchase-time customizations, end to end on the real stack:
 * create product with options -> validate/reject bad selections -> cart
 * line merging/splitting -> checkout snapshot + server-computed deltas.
 */
describe("Integration: Purchase-Time Customizations (ISS-115)", () => {
  const stamp = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  let variantId: string;
  let engravingOptionId: string;
  let giftWrapOptionId: string;
  let giftPremiumValueId: string;

  beforeAll(async () => {
    const prod = await catalogService.createProduct({
      title: `Customizable Mug ${stamp}`,
      slug: `cust-mug-${stamp}`,
      variants: [
        {
          name: "Standard",
          sku: `SKU-CUST-${stamp}`,
          priceInCents: 5900,
          currency: "USD",
          initialStock: 50,
        },
      ],
      options: [
        { name: "Engraving", type: "text", required: true, sortOrder: 0, values: [] },
        {
          name: "Gift wrap",
          type: "select",
          required: false,
          sortOrder: 1,
          values: [
            { value: "None", priceDeltaInCents: 0, sortOrder: 0 },
            { value: "Premium box", priceDeltaInCents: 500, sortOrder: 1 },
          ],
        },
      ],
    });

    const full = await catalogService.getProductById(prod.id);
    const engraving = full?.options.find((o) => o.name === "Engraving");
    const giftWrap = full?.options.find((o) => o.name === "Gift wrap");
    if (!full?.variants[0] || !engraving || !giftWrap) {
      throw new Error("Failed to create customizable test product");
    }

    variantId = full.variants[0].id;
    engravingOptionId = engraving.id;
    giftWrapOptionId = giftWrap.id;
    const premium = giftWrap.values.find((v) => v.value === "Premium box");
    if (!premium) throw new Error("Premium box value missing");
    giftPremiumValueId = premium.id;
  });

  it("persists option definitions and price deltas through createProduct", () => {
    // Definitions were loaded in beforeAll; assert the shape here.
    expect(engravingOptionId).toBeDefined();
    expect(giftWrapOptionId).toBeDefined();
    expect(giftPremiumValueId).toBeDefined();
  });

  it("enforces per-type value rules at product creation", async () => {
    await expect(
      catalogService.createProduct({
        title: `Bad Checkbox ${stamp}`,
        slug: `bad-checkbox-${stamp}`,
        variants: [
          { name: "Standard", sku: `SKU-BC-${stamp}`, priceInCents: 100, initialStock: 1 },
        ],
        options: [
          {
            name: "Add-on",
            type: "checkbox",
            required: false,
            values: [
              { value: "One", priceDeltaInCents: 0 },
              { value: "Two", priceDeltaInCents: 0 },
            ],
          },
        ],
      })
    ).rejects.toThrow(/exactly one value/);

    await expect(
      catalogService.createProduct({
        title: `Bad Select ${stamp}`,
        slug: `bad-select-${stamp}`,
        variants: [
          { name: "Standard", sku: `SKU-BS-${stamp}`, priceInCents: 100, initialStock: 1 },
        ],
        options: [{ name: "Pick one", type: "select", required: false, values: [] }],
      })
    ).rejects.toThrow(/at least one value/);

    await expect(
      catalogService.createProduct({
        title: `Bad Text ${stamp}`,
        slug: `bad-text-${stamp}`,
        variants: [
          { name: "Standard", sku: `SKU-BT-${stamp}`, priceInCents: 100, initialStock: 1 },
        ],
        options: [
          {
            name: "Notes",
            type: "text",
            required: false,
            values: [{ value: "not allowed", priceDeltaInCents: 0 }],
          },
        ],
      })
    ).rejects.toThrow(/cannot have values/);
  });

  it("rejects invalid selections at add-to-cart time", async () => {
    const cartId = await cartService.getOrCreateGuestCart(`cust_guest_${stamp}`);

    // Missing required option (engraving).
    await expect(
      cartService.addItem(cartId, {
        variantId,
        quantity: 1,
        selectedOptions: { [giftWrapOptionId]: { valueId: giftPremiumValueId } },
      })
    ).rejects.toThrow(InvalidOptionSelectionError);

    // Unknown option id.
    await expect(
      cartService.addItem(cartId, {
        variantId,
        quantity: 1,
        selectedOptions: {
          [engravingOptionId]: { text: "OK" },
          ["99999999-9999-4999-8999-999999999999"]: { valueId: giftPremiumValueId },
        },
      })
    ).rejects.toThrow(/does not belong to this product/);

    // Value id that does not belong to its option (option id as value id).
    await expect(
      cartService.addItem(cartId, {
        variantId,
        quantity: 1,
        selectedOptions: {
          [engravingOptionId]: { text: "OK" },
          [giftWrapOptionId]: { valueId: giftWrapOptionId },
        },
      })
    ).rejects.toThrow(/does not belong to option/);

    // Oversized free text is rejected by the Zod shape layer (max 200);
    // whitespace-only text passes shape validation and is rejected by the
    // semantic layer (normalizeSelections trims, then enforces 1-200).
    await expect(
      cartService.addItem(cartId, {
        variantId,
        quantity: 1,
        selectedOptions: { [engravingOptionId]: { text: "x".repeat(201) } },
      })
    ).rejects.toThrow(/200/);

    await expect(
      cartService.addItem(cartId, {
        variantId,
        quantity: 1,
        selectedOptions: { [engravingOptionId]: { text: "   " } },
      })
    ).rejects.toThrow(InvalidOptionSelectionError);
  });

  it("merges identical selections and splits distinct ones into separate lines", async () => {
    const cartId = await cartService.getOrCreateGuestCart(`cust_split_${stamp}`);

    await cartService.addItem(cartId, {
      variantId,
      quantity: 1,
      selectedOptions: {
        [engravingOptionId]: { text: "To A.G." },
        [giftWrapOptionId]: { valueId: giftPremiumValueId },
      },
    });
    await cartService.addItem(cartId, {
      variantId,
      quantity: 1,
      selectedOptions: {
        [engravingOptionId]: { text: "To A.G." },
        [giftWrapOptionId]: { valueId: giftPremiumValueId },
      },
    });
    await cartService.addItem(cartId, {
      variantId,
      quantity: 1,
      selectedOptions: {
        [engravingOptionId]: { text: "To B.G." },
        [giftWrapOptionId]: { valueId: giftPremiumValueId },
      },
    });

    const cart = await cartService.getCart(cartId);
    expect(cart).not.toBeNull();
    expect(cart!.items).toHaveLength(2);

    const merged = cart!.items.find((i) =>
      i.selectedOptions.some((o) => o.text === "To A.G.")
    );
    const split = cart!.items.find((i) =>
      i.selectedOptions.some((o) => o.text === "To B.G.")
    );

    expect(merged!.quantity).toBe(2);
    expect(split!.quantity).toBe(1);

    // Deltas are resolved server-side from product_option_values.
    for (const item of [merged!, split!]) {
      expect(item.optionsDeltaInCents).toBe(500);
      const gift = item.selectedOptions.find((o) => o.optionId === giftWrapOptionId);
      expect(gift?.valueLabel).toBe("Premium box");
      expect(gift?.priceDeltaInCents).toBe(500);
    }

    // Subtotal includes deltas: (5900 + 500) * 3.
    expect(cart!.subtotalInCents).toBe(19200);
  });

  it("snapshots selections immutably at checkout and prices deltas server-side", async () => {
    const cartId = await cartService.getOrCreateGuestCart(`cust_checkout_${stamp}`);
    await cartService.addItem(cartId, {
      variantId,
      quantity: 2,
      selectedOptions: {
        [engravingOptionId]: { text: "For A.G." },
        [giftWrapOptionId]: { valueId: giftPremiumValueId },
      },
    });

    const order = await orderService.checkout({
      cartId,
      guestEmail: "customizations@example.com",
      idempotencyKey: `idem_cust_${stamp}_${Math.random()}`,
      shippingInCents: 1000,
      taxRateBps: 1600,
      shippingAddress: {
        fullName: "Jane Doe",
        line1: "Av. Reforma 123",
        city: "Mexico City",
        state: "CDMX",
        postalCode: "06600",
        country: "MX",
      },
      billingAddress: {
        fullName: "Jane Doe",
        line1: "Av. Reforma 123",
        city: "Mexico City",
        state: "CDMX",
        postalCode: "06600",
        country: "MX",
      },
    });

    // (5900 + 500) * 2 = 12800 subtotal; 16% tax = 2048; + 1000 shipping.
    expect(order.subtotalInCents).toBe(12800);
    expect(order.taxInCents).toBe(2048);
    expect(order.totalInCents).toBe(15848);

    const fullOrder = await orderService.getOrderById(order.id);
    const item = fullOrder?.items[0];
    expect(item).toBeDefined();
    // Effective unit price bakes in the delta; unit * quantity === total.
    expect(item!.unitPriceInCents).toBe(6400);
    expect(item!.quantity).toBe(2);
    expect(item!.totalPriceInCents).toBe(12800);
    expect(item!.unitPriceInCents * item!.quantity).toBe(item!.totalPriceInCents);

    const snapshot = item!.optionsSnapshot;
    expect(snapshot).toHaveLength(2);

    const engravingSnapshot = snapshot.find((o) => o.optionName === "Engraving");
    expect(engravingSnapshot?.text).toBe("For A.G.");
    expect(engravingSnapshot?.priceDeltaInCents).toBe(0);

    const giftSnapshot = snapshot.find((o) => o.optionName === "Gift wrap");
    expect(giftSnapshot?.valueLabel).toBe("Premium box");
    expect(giftSnapshot?.priceDeltaInCents).toBe(500);
  });
});
