import { describe, it, expect, beforeAll } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../../src/infrastructure/db/schema";
import { db } from "../../src/infrastructure/db/client";
import { runtimeDatabaseUrl } from "../../src/infrastructure/db/urls";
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
  let collaboratorId: string;

  beforeAll(async () => {
    // 1. Create collaborator & availability
    const [collab] = await db
      .insert(users)
      .values({ email: `test-collab-${Date.now()}@example.com`, role: "collaborator" })
      .returning();

    collaboratorId = collab!.id;
    await db.insert(collaboratorProfiles).values({
      userId: collaboratorId,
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
    await expect(
      reserveSlotForCheckout({
        variantId,
        customerId,
        scheduledStartAt: slotToBook.start,
        scheduledEndAt: new Date(slotToBook.start.getTime() + 15 * 60 * 1000),
      }),
    ).rejects.toMatchObject({ code: "booking_conflict" });

    const collaboratorId = slotToBook.availableCollaboratorIds[0]!;
    const explicitSlot = slots.find(
      (slot) =>
        slot.start.getTime() !== slotToBook.start.getTime() &&
        slot.availableCollaboratorIds.includes(collaboratorId),
    )!;
    const explicitReservation = await reserveSlotForCheckout({
      variantId,
      customerId,
      scheduledStartAt: explicitSlot.start,
      scheduledEndAt: explicitSlot.end,
      collaboratorId: collaboratorId.toUpperCase(),
    });
    expect(explicitReservation.collaboratorId).toBe(collaboratorId);
  });

  it("reserves a midnight slot advertised for an explicit collaborator", async () => {
    const midnight = new Date();
    midnight.setUTCDate(midnight.getUTCDate() + 1);
    midnight.setUTCHours(0, 0, 0, 0);
    await db.insert(collaboratorAvailability).values({
      collaboratorId,
      dayOfWeek: midnight.getUTCDay(),
      startMinutes: 0,
      endMinutes: 60,
    });
    const dayEnd = new Date(midnight.getTime() + 24 * 60 * 60 * 1000 - 1);
    const slots = await getAvailableSlotsForVariant({
      variantId,
      startDate: midnight,
      endDate: dayEnd,
    });
    const midnightSlot = slots.find((slot) => slot.start.getTime() === midnight.getTime());
    expect(midnightSlot).toBeDefined();
    const midnightCollaboratorId = midnightSlot!.availableCollaboratorIds[0]!;
    const reserved = await reserveSlotForCheckout({
      variantId,
      customerId,
      scheduledStartAt: midnightSlot!.start,
      scheduledEndAt: midnightSlot!.end,
      collaboratorId: midnightCollaboratorId,
    });
    expect(reserved.scheduledStartAt.getTime()).toBe(midnight.getTime());

    // This test writes a 00:00-01:00 availability row for a *shared* collaborator.
    // Left behind, it makes the next test's slots[0] the 00:30 slot (whose 01:00
    // adjacency does not exist), so that test fails whenever the suite runs after
    // 17:00 UTC — i.e. once today's 09:00-17:00 slots have passed. Remove it.
    await db
      .delete(collaboratorAvailability)
      .where(
        and(
          eq(collaboratorAvailability.collaboratorId, collaboratorId),
          eq(collaboratorAvailability.startMinutes, 0),
        ),
      );
  });

  it("keeps slots inside the exact requested UTC window", async () => {
    const start = new Date("2099-01-01T12:00:00.000Z");
    const end = new Date("2099-01-02T10:00:00.000Z");
    const slots = await getAvailableSlotsForVariant({ variantId, startDate: start, endDate: end });
    expect(slots.length).toBeGreaterThan(0);
    expect(slots.every((slot) => slot.start >= start && slot.end <= end)).toBe(true);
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

    const concurrentSql = postgres(runtimeDatabaseUrl(), { max: 2, prepare: false });
    const concurrentDb = drizzle(concurrentSql, { schema });
    const bookingNumbers = [generateBookingNumber(), generateBookingNumber()];
    const exactAttemptNumber = generateBookingNumber();
    let waiting = 0;
    let settled = false;
    let releaseGate!: () => void;
    let rejectGate!: (reason: unknown) => void;
    const gate = new Promise<void>((resolve, reject) => {
      releaseGate = resolve;
      rejectGate = reject;
    });
    const deadline = setTimeout(() => {
      if (!settled) {
        settled = true;
        rejectGate(new Error("Concurrent insert gate timed out"));
      }
    }, 8_000);
    const failGate = (error: unknown) => {
      if (!settled) {
        settled = true;
        rejectGate(error);
      }
    };
    const insertConcurrently = (bookingNumber: string) =>
      concurrentDb
        .transaction(async (tx) => {
          waiting += 1;
          if (waiting === 2 && !settled) {
            settled = true;
            releaseGate();
          }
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
        })
        .catch((error: unknown) => {
          failGate(error);
          throw error;
        });

    try {
      const attempts = await Promise.allSettled(bookingNumbers.map(insertConcurrently));
      expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1);

      // A committed conflicting row deterministically exercises the named
      // exclusion violation independently of PostgreSQL's concurrent wait order.
      let rejectedInsert: unknown;
      try {
        await db.insert(bookings).values({
          bookingNumber: exactAttemptNumber,
          variantId,
          userId: customerId,
          collaboratorId,
          status: "pending",
          scheduledStartAt: slot.start,
          scheduledEndAt: slot.end,
        });
      } catch (error) {
        rejectedInsert = error;
      }
      expect(rejectedInsert).toBeDefined();
      const exactError = postgresError(rejectedInsert);
      expect(exactError.code).toBe("23P01");
      expect(exactError.constraint_name ?? exactError.constraint).toBe(
        "bookings_no_overlapping_active_collaborator",
      );
    } finally {
      clearTimeout(deadline);
      // Promise.allSettled above guarantees both transactions have completed;
      // close the dedicated two-connection pool only after both settle.
      await concurrentSql.end({ timeout: 5 });
      await db
        .delete(bookings)
        .where(inArray(bookings.bookingNumber, [...bookingNumbers, exactAttemptNumber]));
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
