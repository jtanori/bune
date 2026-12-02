import { describe, it, expect, beforeAll } from "vitest";
import { db } from "../../src/infrastructure/db/client";
import {
  users,
  collaboratorProfiles,
  collaboratorAvailability,
  products,
  productVariants,
  bookingConfigs,
  bookings,
} from "../../src/infrastructure/db/schema";
import { getAvailableSlotsForVariant, reserveSlotForCheckout } from "../../src/modules/booking/service";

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
  });
});
