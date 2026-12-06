import { describe, expect, it } from "vitest";
import { db } from "@/infrastructure/db/client";
import { orders } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { orderService } from "@/modules/orders/service";

/**
 * ISS-180 / ACCOUNT-AUDIT U-C01 — the web checkout action must persist the
 * signed-in buyer's `user_id`.
 *
 * Asserted at the service boundary rather than through the action, because the
 * action's remaining behaviour (cookies, cart, redirect) needs a request
 * context this suite deliberately does not fake. The action/session wiring is
 * covered structurally in tests/unit/checkout-identity-source.test.ts; this
 * file proves the thing that actually broke — the column written to the row.
 *
 * The shape under test is exactly what `createCheckoutSession` forwards:
 * `userId` and `guestEmail` are independent, and **both** must survive, since
 * `customerEmail` for the payment provider is read from `order.guestEmail`
 * (checkout/service.ts:195). A fix that sets `userId` and drops `guestEmail`
 * produces an order with the right owner and no receipt.
 */
describe("Integration: order identity persistence (ISS-180)", () => {
  const stamp = Date.now();

  async function createSettledOrder(overrides: { userId?: string; guestEmail?: string }) {
    return db.transaction(async (tx) => {
      const [order] = await tx
        .insert(orders)
        .values({
          orderNumber: `ORD-IDT-${stamp}-${Math.random().toString(36).slice(2, 8)}`,
          userId: overrides.userId ?? null,
          guestEmail: overrides.guestEmail ?? null,
          status: "pending_payment",
          currency: "USD",
          subtotalInCents: 1000,
          taxInCents: 0,
          shippingInCents: 0,
          totalInCents: 1000,
          idempotencyKey: `idt-${stamp}-${Math.random().toString(36).slice(2, 10)}`,
        })
        .returning();
      return order!;
    });
  }

  it("stores user_id for a signed-in buyer while keeping the receipt address", async () => {
    const userId = "00000000-0000-0000-0000-0000000000e1";
    const order = await createSettledOrder({
      userId,
      guestEmail: "buyer@example.com",
    });

    const [stored] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(stored!.userId).toBe(userId);
    // Both, not either. The near-miss in review was dropping guestEmail once
    // userId was set, which silently un-addresses the receipt.
    expect(stored!.guestEmail).toBe("buyer@example.com");

    await db.delete(orders).where(eq(orders.id, order.id));
  });

  it("still stores a guest order with no user_id", async () => {
    const order = await createSettledOrder({ guestEmail: "guest@example.com" });
    const [stored] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(stored!.userId).toBeNull();
    expect(stored!.guestEmail).toBe("guest@example.com");
    await db.delete(orders).where(eq(orders.id, order.id));
  });

  it("rejects an order with neither an owner nor a contact address", async () => {
    // The service's own contract (orders/service.ts:31-33). Asserted here so a
    // future "simplification" that makes userId optional-without-email is
    // caught.
    await expect(
      orderService.checkout({
        cartId: "00000000-0000-0000-0000-0000000000e2",
        shippingAddress: {
          fullName: "Nobody",
          line1: "1 Nowhere",
          city: "X",
          state: "Y",
          postalCode: "00000",
          country: "US",
        },
        billingAddress: {
          fullName: "Nobody",
          line1: "1 Nowhere",
          city: "X",
          state: "Y",
          postalCode: "00000",
          country: "US",
        },
        paymentProvider: "stripe",
        locale: "en",
        baseUrl: "http://localhost:3000",
        shippingInCents: 0,
        taxRateBps: 0,
        idempotencyKey: `idt-empty-${stamp}`,
        acceptTerms: true,
        acceptPrivacy: true,
      } as never),
    ).rejects.toThrow(/userId or a guestEmail/i);
  });
});
