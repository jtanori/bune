import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/infrastructure/db/client";
import { orders } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";

/**
 * ISS-117 DASH-P1-AC-02 (integration half): order fulfill/cancel persistence
 * through `updateOrderStatusAction` on the real DB stack, plus the
 * collaborator-isolation guard on the same action (ISS-117 DASH-P1-AC-05:
 * collaborators may only move orders assigned to them).
 *
 * The session is mocked at the auth-service boundary (pattern from
 * tests/integration/admin-rbac.test.ts) and `next/cache` is stubbed because
 * revalidatePath has no request context in vitest.
 */
const { getCurrentUserMock } = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
}));

vi.mock("@/modules/auth/service", () => ({
  getCurrentUser: getCurrentUserMock,
}));
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import { updateOrderStatusAction } from "@/app/actions/portal";

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

describe("Integration: admin order status actions (ISS-117)", () => {
  const orderNumber = `E2E-INT-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  let orderId: string;

  afterAll(async () => {
    if (orderId) {
      await db.delete(orders).where(eq(orders.id, orderId));
    }
  });

  it("persists fulfill and cancel transitions for an admin actor", async () => {
    const [order] = await db
      .insert(orders)
      .values({
        orderNumber,
        status: "paid",
        subtotalInCents: 1000,
        totalInCents: 1000,
      })
      .returning({ id: orders.id });
    expect(order).toBeDefined();
    orderId = order!.id;

    getCurrentUserMock.mockResolvedValue({
      id: "00000000-0000-0000-0000-000000000009",
      email: "admin@example.com",
      role: "admin",
    });

    await updateOrderStatusAction(
      formData({ orderId, status: "fulfilled", locale: "en" }),
    );
    let [row] = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    expect(row!.status).toBe("fulfilled");

    await updateOrderStatusAction(
      formData({ orderId, status: "cancelled", locale: "en" }),
    );
    [row] = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    expect(row!.status).toBe("cancelled");
  });

  it("rejects a collaborator moving an order that is not assigned to them", async () => {
    // orderId fixture from the previous test is unassigned.
    getCurrentUserMock.mockResolvedValue({
      id: "00000000-0000-0000-0000-00000000000a",
      email: "collaborator@example.com",
      role: "collaborator",
    });

    await expect(
      updateOrderStatusAction(formData({ orderId, status: "fulfilled" })),
    ).rejects.toThrow(/not assigned to this collaborator/i);

    // Status must be unchanged (still cancelled from the admin transition).
    const [row] = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    expect(row!.status).toBe("cancelled");
  });

  it("rejects an anonymous caller", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    await expect(
      updateOrderStatusAction(formData({ orderId, status: "fulfilled" })),
    ).rejects.toThrow(/Forbidden/i);
  });
});
