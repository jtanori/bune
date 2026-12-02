import { describe, it, expect, beforeAll } from "vitest";
import { catalogService } from "../../src/modules/catalog/service";
import { cartService } from "../../src/modules/cart/service";
import { orderService } from "../../src/modules/orders/service";

describe("Integration: Idempotent Checkout and Point-in-Time Order Preservation", () => {
  let variantId: string;

  beforeAll(async () => {
    const prod = await catalogService.createProduct({
      title: `Checkout Test Product ${Date.now()}`,
      slug: `chk-test-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      variants: [
        {
          name: "Standard",
          sku: `SKU-CHK-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
          priceInCents: 5900,
          currency: "USD",
          initialStock: 50,
        },
      ],
    });
    const full = await catalogService.getProductById(prod.id);
    if (!full || !full.variants[0]) {
      throw new Error("Failed to create checkout test product");
    }
    variantId = full.variants[0].id;
  });

  it("executes atomic checkout, creates immutable order snapshots, and clears cart", async () => {
    const guestSessionId = `checkout_guest_${Date.now()}`;
    const cartId = await cartService.getOrCreateGuestCart(guestSessionId);
    await cartService.addItem(cartId, { variantId, quantity: 2 });

    const idempotencyKey = `idem_${Date.now()}_${Math.random()}`;

    const order = await orderService.checkout({
      cartId,
      guestEmail: "customer@example.com",
      idempotencyKey,
      shippingInCents: 1000,
      taxRateBps: 1600, // 16% IVA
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

    expect(order.id).toBeDefined();
    expect(order.orderNumber).toMatch(/^ORD-/);
    expect(order.status).toBe("pending_payment");
    expect(order.subtotalInCents).toBe(11800); // 2 * 5900
    expect(order.shippingInCents).toBe(1000);
    expect(order.taxInCents).toBe(1888); // 16% of 11800
    expect(order.totalInCents).toBe(14688); // 11800 + 1000 + 1888

    // Verify order item point-in-time preservation
    const fullOrder = await orderService.getOrderById(order.id);
    expect(fullOrder?.items.length).toBe(1);
    expect(fullOrder?.items[0]?.unitPriceInCents).toBe(5900);
    expect(fullOrder?.addresses.length).toBe(2);

    // Verify cart was cleared after checkout
    const postCheckoutCart = await cartService.getCart(cartId);
    expect(postCheckoutCart?.items.length).toBe(0);

    // Verify Idempotency replay returns existing order without creating new records
    const replayOrder = await orderService.checkout({
      cartId,
      guestEmail: "customer@example.com",
      idempotencyKey,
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

    expect(replayOrder?.id).toBe(order.id);
    expect(replayOrder?.orderNumber).toBe(order.orderNumber);
  });
});
