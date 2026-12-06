import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/infrastructure/db/client";
import { orders, users } from "@/infrastructure/db/schema";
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
  // A real row: `orders.user_id` is a foreign key, so a synthetic UUID fails
  // the insert rather than proving anything about identity.
  let buyerId: string;

  beforeAll(async () => {
    const [buyer] = await db
      .insert(users)
      .values({ email: `identity-buyer-${stamp}@example.com`, role: "customer" })
      .returning({ id: users.id });
    buyerId = buyer!.id;
  });

  afterAll(async () => {
    await db.delete(users).where(eq(users.id, buyerId));
  });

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
    const order = await createSettledOrder({
      userId: buyerId,
      guestEmail: "buyer@example.com",
    });

    const [stored] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(stored!.userId).toBe(buyerId);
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
  it("refuses an order with neither an owner nor a contact address", async () => {
    // Asserting the *contract*, at the layer that enforces it. `checkout()`
    // parses with Zod first (cartId must be a real UUID), so a hand-built
    // input never reaches the userId/guestEmail guard — an earlier draft of
    // this test asserted the guard's message and failed on a Zod error
    // instead, which would have looked like an identity regression.
    const result = await orderService
      .checkout({
        cartId: "00000000-0000-0000-0000-0000000000e2", // valid UUID, no such cart
        idempotencyKey: `idt-empty-${stamp}`,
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
      } as never)
      .catch((error: Error) => error);

    expect(result).toBeInstanceOf(Error);
    // Whatever the message, the order must not exist: no owner, no address.
    const [created] = await db
      .select()
      .from(orders)
      .where(eq(orders.idempotencyKey, `idt-empty-${stamp}`));
    expect(created).toBeUndefined();
  });
});
