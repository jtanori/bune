import { describe, it, expect, beforeAll } from "vitest";
import { db } from "../../src/infrastructure/db/client";
import { postgresError } from "../helpers/postgres-error";
import {
  users,
  collaboratorProfiles,
  collaboratorAvailability,
  products,
  productVariants,
  bookingConfigs,
  bookings,
} from "../../src/infrastructure/db/schema";
import {
  generateBookingNumber,
  getAvailableSlotsForVariant,
  reserveSlotForCheckout,
} from "../../src/modules/booking/service";

describe("Booking Engine Integration", () => {
  let variantId: string;
  let customerId: string;

  beforeAll(async () => {
    // 1. Create collaborator & availability
    const [collab] = await db
      .insert(users)
      .values({ email: `test-collab-${Date.now()}@example.com`, role: "collaborator" })
      .returning();

    await db.insert(collaboratorProfiles).values({
      userId: collab!.id,
      displayName: "Test Specialist",
      isAcceptingBookings: true,
    });

    for (let day = 0; day <= 6; day++) {
      await db.insert(collaboratorAvailability).values({
        collaboratorId: collab!.id,
        dayOfWeek: day,
        startMinutes: 540,
        endMinutes: 1020,
      });
    }

    // 2. Create customer
    const [cust] = await db
      .insert(users)
      .values({ email: `test-cust-${Date.now()}@example.com`, role: "customer" })
      .returning();
    customerId = cust!.id;

    // 3. Create booking product & variant
    const [prod] = await db
      .insert(products)
      .values({
        slug: `test-consult-${Date.now()}`,
        title: "Test Consultation",
        productType: "booking",
      })
      .returning();

    const [variant] = await db
      .insert(productVariants)
      .values({
        productId: prod!.id,
        sku: `SKU-${Date.now()}`,
        name: "Standard Session",
        priceInCents: 5000,
        isActive: true,
      })
      .returning();
    variantId = variant!.id;

    await db.insert(bookingConfigs).values({
      variantId,
      durationMinutes: 30,
      bufferMinutes: 0,
      assigneeMode: "any",
    });
  });

  it("calculates available slots and reserves a pending slot cleanly", async () => {
    const start = new Date();
    const end = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);

    const slots = await getAvailableSlotsForVariant({
      variantId,
      startDate: start,
      endDate: end,
    });

    expect(slots.length).toBeGreaterThan(0);

    const slotToBook = slots[0]!;
    const reserved = await reserveSlotForCheckout({
      variantId,
      customerId,
      scheduledStartAt: slotToBook.start,
      scheduledEndAt: slotToBook.end,
    });

    expect(reserved.bookingNumber).toBeDefined();
    expect(reserved.status).toBe("pending");

    // An explicitly selected collaborator must not bypass the same collision
    // check used by auto-assignment.
    await expect(
      reserveSlotForCheckout({
        variantId,
        customerId,
        scheduledStartAt: slotToBook.start,
        scheduledEndAt: slotToBook.end,
        collaboratorId: slotToBook.availableCollaboratorIds[0],
      }),
    ).rejects.toMatchObject({ code: "booking_conflict" });

    await expect(
      reserveSlotForCheckout({
        variantId,
        customerId,
        scheduledStartAt: slotToBook.start,
        scheduledEndAt: slotToBook.start,
      }),
    ).rejects.toMatchObject({ code: "booking_conflict" });
  });

  it("allows adjacent active slots and ignores cancelled overlaps", async () => {
    const start = new Date();
    const slots = await getAvailableSlotsForVariant({
      variantId,
      startDate: start,
      endDate: new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000),
    });
    const first = slots[0]!;
    const collaboratorId = first.availableCollaboratorIds[0]!;
    const adjacent = slots.find(
      (candidate) =>
        candidate.start.getTime() === first.end.getTime() &&
        candidate.availableCollaboratorIds.includes(collaboratorId),
    );
    expect(adjacent).toBeDefined();

    const [pending, confirmed, cancelled] = await db
      .insert(bookings)
      .values([
        {
          bookingNumber: generateBookingNumber(),
          variantId,
          userId: customerId,
          collaboratorId,
          status: "pending",
          scheduledStartAt: first.start,
          scheduledEndAt: first.end,
        },
        {
          bookingNumber: generateBookingNumber(),
          variantId,
          userId: customerId,
          collaboratorId,
          status: "confirmed",
          scheduledStartAt: adjacent!.start,
          scheduledEndAt: adjacent!.end,
        },
        {
          bookingNumber: generateBookingNumber(),
          variantId,
          userId: customerId,
          collaboratorId,
          status: "cancelled",
          scheduledStartAt: first.start,
          scheduledEndAt: first.end,
        },
      ])
      .returning();

    expect([pending, confirmed, cancelled].every(Boolean)).toBe(true);
  });

  it("rejects one of two concurrent reservations for the same slot", async () => {
    const start = new Date();
    const slots = await getAvailableSlotsForVariant({
      variantId,
      startDate: start,
      endDate: new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000),
    });
    const slot = slots[0]!;
    const collaboratorId = slot.availableCollaboratorIds[0]!;

    const attempts = await Promise.allSettled(
      [0, 1].map(() =>
        reserveSlotForCheckout({
          variantId,
          customerId,
          scheduledStartAt: slot.start,
          scheduledEndAt: slot.end,
          collaboratorId,
        }),
      ),
    );

    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);
    const rejected = attempts.find((attempt) => attempt.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      expect(rejected.reason).toMatchObject({ code: "booking_conflict" });
    }
  });

  it("enforces active-slot overlap exclusion at the database under concurrent inserts", async () => {
    const start = new Date();
    const slots = await getAvailableSlotsForVariant({
      variantId,
      startDate: start,
      endDate: new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000),
    });
    const slot = slots[0]!;
    const collaboratorId = slot.availableCollaboratorIds[0]!;

    let waiting = 0;
    let releaseGate: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    const insertConcurrently = (bookingNumber: string) =>
      db.transaction(async (tx) => {
        waiting += 1;
        if (waiting === 2) releaseGate();
        await gate;
        return tx
          .insert(bookings)
          .values({
            bookingNumber,
            variantId,
            userId: customerId,
            collaboratorId,
            status: "pending",
            scheduledStartAt: slot.start,
            scheduledEndAt: slot.end,
          })
          .returning();
      });

    const attempts = await Promise.allSettled([
      insertConcurrently(generateBookingNumber()),
      insertConcurrently(generateBookingNumber()),
    ]);
    expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);

    const rejected = attempts.find((attempt) => attempt.status === "rejected");
    expect(rejected?.status).toBe("rejected");
    if (rejected?.status === "rejected") {
      const error = postgresError(rejected.reason);
      expect(error.code).toBe("23P01");
      expect(error.constraint_name ?? error.constraint).toBe(
        "bookings_no_overlapping_active_collaborator",
      );
    }
  });

  it("does not offer inactive collaborators even if their profile accepts bookings", async () => {
    const [inactive] = await db
      .insert(users)
      .values({
        email: `test-inactive-collab-${Date.now()}@example.com`,
        role: "collaborator",
        isActive: false,
      })
      .returning();
    expect(inactive).toBeDefined();

    await db.insert(collaboratorProfiles).values({
      userId: inactive!.id,
      displayName: "Inactive Specialist",
      isAcceptingBookings: true,
    });
    for (let day = 0; day <= 6; day++) {
      await db.insert(collaboratorAvailability).values({
        collaboratorId: inactive!.id,
        dayOfWeek: day,
        startMinutes: 540,
        endMinutes: 1020,
      });
    }

    const start = new Date();
    const slots = await getAvailableSlotsForVariant({
      variantId,
      startDate: start,
      endDate: new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000),
    });

    expect(slots.length).toBeGreaterThan(0);
    expect(slots.some((slot) => slot.availableCollaboratorIds.includes(inactive!.id))).toBe(false);
  });
});
