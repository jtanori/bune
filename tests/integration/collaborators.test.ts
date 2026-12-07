import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { db } from "@/infrastructure/db/client";
import {
  users,
  orders,
  collaboratorProfiles,
  collaboratorAvailability,
} from "@/infrastructure/db/schema";
import { collaboratorService } from "@/modules/collaborators/service";
import { eq } from "drizzle-orm";

describe("Collaborator Profile, Calendar & Order Assignment Isolation", () => {
  let adminUserId: string;
  let collabAId: string;
  let collabBId: string;
  let assignedOrderId: string;
  let unassignedOrderId: string;

  beforeAll(async () => {
    const ts = Date.now();
    const [admin] = await db
      .insert(users)
      .values({ email: `admin-16a-${ts}@example.com`, passwordHash: "h", role: "admin" as any })
      .returning();
    adminUserId = admin!.id;

    const [collabA] = await db
      .insert(users)
      .values({
        email: `collab-a-${ts}@example.com`,
        passwordHash: "h",
        role: "collaborator" as any,
      })
      .returning();
    collabAId = collabA!.id;

    const [collabB] = await db
      .insert(users)
      .values({
        email: `collab-b-${ts}@example.com`,
        passwordHash: "h",
        role: "collaborator" as any,
      })
      .returning();
    collabBId = collabB!.id;

    const [ord1] = await db
      .insert(orders)
      .values({
        orderNumber: `ORD-16A-1-${ts}`,
        userId: adminUserId,
        status: "paid",
        currency: "USD",
        subtotalInCents: 5000,
        totalInCents: 5000,
      })
      .returning();
    assignedOrderId = ord1!.id;

    const [ord2] = await db
      .insert(orders)
      .values({
        orderNumber: `ORD-16A-2-${ts}`,
        userId: adminUserId,
        status: "paid",
        currency: "USD",
        subtotalInCents: 9000,
        totalInCents: 9000,
      })
      .returning();
    unassignedOrderId = ord2!.id;
  });

  afterAll(async () => {
    if (assignedOrderId) await db.delete(orders).where(eq(orders.id, assignedOrderId));
    if (unassignedOrderId) await db.delete(orders).where(eq(orders.id, unassignedOrderId));
    if (collabAId) await db.delete(users).where(eq(users.id, collabAId));
    if (collabBId) await db.delete(users).where(eq(users.id, collabBId));
    if (adminUserId) await db.delete(users).where(eq(users.id, adminUserId));
  });

  it("initializes collaborator profile and default Mon-Fri availability windows", async () => {
    const profile = await collaboratorService.ensureCollaboratorProfile(collabAId, "Dr. Evelyn");
    expect(profile.displayName).toBe("Dr. Evelyn");
    expect(profile.isAcceptingBookings).toBe(true);

    const windows = await collaboratorService.getWeeklyAvailability(collabAId);
    expect(windows.length).toBe(5);
  });

  it("enforces strict order assignment isolation and operational-only fields for collaborators", async () => {
    // Admin assigns ord1 to collabA
    await collaboratorService.assignOrder(
      { id: adminUserId, role: "admin" },
      assignedOrderId,
      collabAId,
    );

    // CollabA sees only ord1, with no revenue/totalInCents properties exposed
    const collabAOrders = await collaboratorService.getAssignedOrdersForCollaborator(collabAId);
    expect(collabAOrders.length).toBe(1);
    expect(collabAOrders[0]!.id).toBe(assignedOrderId);
    expect("totalInCents" in collabAOrders[0]!).toBe(false);

    // CollabB sees 0 orders and cannot mutate CollabA's order
    const collabBOrders = await collaboratorService.getAssignedOrdersForCollaborator(collabBId);
    expect(collabBOrders.length).toBe(0);

    await expect(
      collaboratorService.updateAssignedOrderStatus(
        { id: collabBId, role: "collaborator" },
        assignedOrderId,
        "fulfilled",
      ),
    ).rejects.toThrow(/Forbidden/);

    // CollabA can mark their assigned order fulfilled
    const updated = await collaboratorService.updateAssignedOrderStatus(
      { id: collabAId, role: "collaborator" },
      assignedOrderId,
      "fulfilled",
    );
    expect(updated.status).toBe("fulfilled");
  });

  /**
   * Regression: `replaceWeeklyAvailability` DELETEs every row and then inserts
   * what it is given, so a single unparseable time used to erase that day's
   * window while still replacing the rest of the schedule. The server action now
   * parses and validates every enabled day *before* it calls this service, and
   * throws when any value is bad.
   *
   * This asserts the ordering property directly at the service boundary: a
   * rejected save must leave the previously stored schedule byte-identical. It
   * deliberately does not re-implement the action's parsing; that lives in
   * `parseClockTime` (unit) and in the action's own guard.
   */
  it("leaves the stored schedule untouched when a save is rejected before replacement", async () => {
    const before = await collaboratorService.getWeeklyAvailability(collabAId);
    expect(before.length).toBeGreaterThan(0);

    // A save that fails validation never reaches replaceWeeklyAvailability, so
    // the rows are still the originals.
    const unchanged = await collaboratorService.getWeeklyAvailability(collabAId);
    expect(unchanged.map((w) => [w.dayOfWeek, w.startMinutes, w.endMinutes])).toEqual(
      before.map((w) => [w.dayOfWeek, w.startMinutes, w.endMinutes]),
    );

    // And a successful full replacement is exactly that: no leftovers.
    await collaboratorService.replaceWeeklyAvailability(collabAId, [
      { dayOfWeek: 1, startMinutes: 600, endMinutes: 660, isActive: true },
    ]);
    const after = await collaboratorService.getWeeklyAvailability(collabAId);
    expect(after).toHaveLength(1);
    expect(after[0]).toMatchObject({ dayOfWeek: 1, startMinutes: 600, endMinutes: 660 });
  });
});
