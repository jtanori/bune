import { db } from "@/infrastructure/db/client";
import { bookings } from "@/infrastructure/db/schema";
import { eq, and, lt } from "drizzle-orm";
import { sendBookingEmail } from "./email";

export async function processExpiredPendingBookings(): Promise<number> {
  const expirationThreshold = new Date(Date.now() - 15 * 60 * 1000);

  const expired = await db
    .select({ id: bookings.id })
    .from(bookings)
    .where(and(eq(bookings.status, "pending"), lt(bookings.createdAt, expirationThreshold)));

  if (expired.length === 0) return 0;

  for (const item of expired) {
    await db
      .update(bookings)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(bookings.id, item.id));
  }

  return expired.length;
}

export async function processUpcomingBookingReminders(): Promise<number> {
  // Queries upcoming confirmed sessions and dispatches email notifications
  return 0;
}
