import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { users, bookings } from "@/infrastructure/db/schema";
import { processExpiredPendingBookings } from "@/modules/booking/jobs";

const unique = Date.now();
let userId: string;
let bookingId: string;

beforeAll(async () => {
  const [user] = await db
    .insert(users)
    .values({ email: `expiry-${unique}@example.com`, passwordHash: "dummy", role: "collaborator" })
    .returning({ id: users.id });
  userId = user!.id;

  const [booking] = await db
    .insert(bookings)
    .values({
      bookingNumber: `BK-EXP-${unique}`,
      collaboratorId: userId,
      status: "pending",
      scheduledStartAt: new Date(Date.now() + 60 * 60 * 1000),
      scheduledEndAt: new Date(Date.now() + 90 * 60 * 1000),
      createdAt: new Date(Date.now() - 20 * 60 * 1000),
      updatedAt: new Date(Date.now() - 20 * 60 * 1000),
    })
    .returning({ id: bookings.id });
  bookingId = booking!.id;
});

afterAll(async () => {
  await db.delete(bookings).where(eq(bookings.id, bookingId));
  await db.delete(users).where(eq(users.id, userId));
});

describe("Integration: Expired pending booking release", () => {
  it("cancels pending bookings older than 15 minutes", async () => {
    const processed = await processExpiredPendingBookings();
    expect(processed).toBeGreaterThanOrEqual(1);

    const [row] = await db
      .select({ status: bookings.status })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    expect(row?.status).toBe("cancelled");
  });
});
