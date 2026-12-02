import { db } from "@/infrastructure/db/client";
import { bookings } from "@/infrastructure/db/schema";
import { and, eq, gt, isNull, lt, lte } from "drizzle-orm";
import { sendBookingEmail, BookingEmailNotification } from "./email";

const BATCH_LIMIT = 50;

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

type ReminderType = Extract<
  BookingEmailNotification["type"],
  "booking_reminder_24h" | "booking_reminder_1h"
>;

interface ReminderRow {
  id: string;
  bookingNumber: string;
  customerEmail: string | null;
  customerName: string | null;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  meetingUrl: string | null;
  voiceOnlyUrl: string | null;
}

async function dispatchReminders(rows: ReminderRow[], type: ReminderType): Promise<number> {
  let sent = 0;

  for (const row of rows) {
    if (!row.customerEmail) continue;

    try {
      await sendBookingEmail({
        type,
        recipientEmail: row.customerEmail,
        recipientName: row.customerName ?? "Customer",
        bookingNumber: row.bookingNumber,
        scheduledStartAt: row.scheduledStartAt,
        scheduledEndAt: row.scheduledEndAt,
        meetingUrl: row.meetingUrl ?? undefined,
        voiceOnlyUrl: row.voiceOnlyUrl ?? undefined,
      });

      const stamp =
        type === "booking_reminder_1h"
          ? { reminder1hSentAt: new Date() }
          : { reminder24hSentAt: new Date() };

      await db
        .update(bookings)
        .set({ ...stamp, updatedAt: new Date() })
        .where(eq(bookings.id, row.id));

      sent += 1;
    } catch {
      // Leave unstamped so the next sweep retries dispatch.
    }
  }

  return sent;
}

/**
 * Sweeps confirmed bookings entering the 24h and 1h windows. Idempotent via
 * reminder stamps. Bookings created inside the 1h window receive only the 1h
 * reminder (the 24h query excludes anything closer than one hour).
 */
export async function processUpcomingBookingReminders(): Promise<number> {
  const now = new Date();
  const inOneHour = new Date(now.getTime() + 60 * 60 * 1000);
  const inOneDay = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const columns = {
    id: bookings.id,
    bookingNumber: bookings.bookingNumber,
    customerEmail: bookings.customerEmail,
    customerName: bookings.customerName,
    scheduledStartAt: bookings.scheduledStartAt,
    scheduledEndAt: bookings.scheduledEndAt,
    meetingUrl: bookings.meetingUrl,
    voiceOnlyUrl: bookings.voiceOnlyUrl,
  };

  const dueInOneHour = await db
    .select(columns)
    .from(bookings)
    .where(
      and(
        eq(bookings.status, "confirmed"),
        isNull(bookings.reminder1hSentAt),
        gt(bookings.scheduledStartAt, now),
        lte(bookings.scheduledStartAt, inOneHour)
      )
    )
    .limit(BATCH_LIMIT);

  const dueInOneDay = await db
    .select(columns)
    .from(bookings)
    .where(
      and(
        eq(bookings.status, "confirmed"),
        isNull(bookings.reminder24hSentAt),
        gt(bookings.scheduledStartAt, inOneHour),
        lte(bookings.scheduledStartAt, inOneDay)
      )
    )
    .limit(BATCH_LIMIT);

  const hourly = await dispatchReminders(dueInOneHour, "booking_reminder_1h");
  const daily = await dispatchReminders(dueInOneDay, "booking_reminder_24h");

  return hourly + daily;
}
