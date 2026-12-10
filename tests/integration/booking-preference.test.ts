import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "../../src/infrastructure/db/client";
import {
  bookingConfigs,
  collaboratorAvailability,
  collaboratorProfiles,
  productVariants,
  products,
  users,
} from "../../src/infrastructure/db/schema";
import {
  isBookingEnabledForUser,
  resolveBookingPreference,
} from "../../src/modules/booking/preference";
import {
  getAvailableSlotsForVariant,
  reserveSlotForCheckout,
} from "../../src/modules/booking/service";

async function createCollaborator(enabled: boolean, suffix: string) {
  const [user] = await db
    .insert(users)
    .values({ email: `pref-${suffix}-${Date.now()}@example.com`, role: "collaborator" })
    .returning();
  await db.insert(collaboratorProfiles).values({
    userId: user!.id,
    displayName: `Pref ${suffix}`,
    isAcceptingBookings: enabled,
  });
  for (let day = 0; day <= 6; day++) {
    await db.insert(collaboratorAvailability).values({
      collaboratorId: user!.id,
      dayOfWeek: day,
      startMinutes: 540,
      endMinutes: 1020,
    });
  }
  return user!;
}

async function createBookingVariant(suffix: string) {
  const [product] = await db
    .insert(products)
    .values({
      slug: `pref-product-${suffix}-${Date.now()}`,
      title: "Preference consultation",
      productType: "booking",
    })
    .returning();
  const [variant] = await db
    .insert(productVariants)
    .values({
      productId: product!.id,
      sku: `PREF-${suffix}-${Date.now()}`,
      name: "Preference session",
      priceInCents: 5000,
      isActive: true,
    })
    .returning();
  await db.insert(bookingConfigs).values({
    variantId: variant!.id,
    durationMinutes: 30,
    bufferMinutes: 0,
    assigneeMode: "any",
  });
  return variant!.id;
}

describe("per-user booking preference (ISS-216)", () => {
  it("reads on, off, and missing profiles from the database", async () => {
    const on = await createCollaborator(true, "on");
    const off = await createCollaborator(false, "off");
    const noProfile = await db
      .insert(users)
      .values({ email: `pref-none-${Date.now()}@example.com`, role: "collaborator" })
      .returning();

    expect(await isBookingEnabledForUser(on.id)).toBe(true);
    expect(await isBookingEnabledForUser(off.id)).toBe(false);
    expect(await isBookingEnabledForUser(noProfile[0]!.id)).toBe(true);
    expect(resolveBookingPreference(null)).toBe(true);
  });

  it("rejects an explicit collaboratorId when that collaborator is off", async () => {
    const off = await createCollaborator(false, "explicit-off");
    const [customer] = await db
      .insert(users)
      .values({ email: `pref-customer-${Date.now()}@example.com`, role: "customer" })
      .returning();
    const variantId = await createBookingVariant("explicit");

    const start = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const end = new Date(start.getTime() + 30 * 60 * 1000);

    await expect(
      reserveSlotForCheckout({
        variantId,
        customerId: customer!.id,
        collaboratorId: off.id,
        scheduledStartAt: start,
        scheduledEndAt: end,
      }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("excludes an off collaborator from availability", async () => {
    const off = await createCollaborator(false, "slots-off");
    const variantId = await createBookingVariant("slots");

    const slots = await getAvailableSlotsForVariant({
      variantId,
      startDate: new Date(),
      endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
    });

    expect(slots.every((slot) => !slot.availableCollaboratorIds.includes(off.id))).toBe(true);
  });

  it("keeps the profile preference when the update omits the control", async () => {
    const collaborator = await createCollaborator(false, "preserve");
    // The service preserves the stored value when `isAcceptingBookings` is
    // undefined, which is how the presence marker reaches it.
    const { collaboratorService } = await import("../../src/modules/collaborators/service");
    await collaboratorService.updateCollaboratorProfile(collaborator.id, {
      displayName: "Preserved name",
      timezone: "UTC",
    });
    const [profile] = await db
      .select()
      .from(collaboratorProfiles)
      .where(eq(collaboratorProfiles.userId, collaborator.id));
    expect(profile?.isAcceptingBookings).toBe(false);
    expect(profile?.displayName).toBe("Preserved name");
  });
});
