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
  const stampField =
    type === "booking_reminder_1h" ? bookings.reminder1hSentAt : bookings.reminder24hSentAt;

  for (const row of rows) {
    if (!row.customerEmail) continue;

    // Re-read immediately before sending: ARCO rectification can change the
    // recipient on an open booking. Skip if the recipient or status changed.
    const [current] = await db
      .select({
        id: bookings.id,
        bookingNumber: bookings.bookingNumber,
        customerEmail: bookings.customerEmail,
        customerName: bookings.customerName,
        scheduledStartAt: bookings.scheduledStartAt,
        scheduledEndAt: bookings.scheduledEndAt,
        meetingUrl: bookings.meetingUrl,
        voiceOnlyUrl: bookings.voiceOnlyUrl,
        status: bookings.status,
      })
      .from(bookings)
      .where(eq(bookings.id, row.id))
      .limit(1);
    if (
      !current ||
      current.status !== "confirmed" ||
      !current.customerEmail ||
      current.customerEmail !== row.customerEmail
    ) {
      continue;
    }

    try {
      await sendBookingEmail({
        type,
        recipientEmail: current.customerEmail,
        recipientName: current.customerName ?? "Customer",
        bookingNumber: current.bookingNumber,
        scheduledStartAt: current.scheduledStartAt,
        scheduledEndAt: current.scheduledEndAt,
        meetingUrl: current.meetingUrl ?? undefined,
        voiceOnlyUrl: current.voiceOnlyUrl ?? undefined,
      });

      const stamp =
        type === "booking_reminder_1h"
          ? { reminder1hSentAt: new Date() }
          : { reminder24hSentAt: new Date() };
      // Conditional stamp: if a correction commits while the provider send is
      // in flight, the recipient comparison fails and the next sweep retries
      // for the corrected address instead of treating it as already sent.
      const updated = await db
        .update(bookings)
        .set({ ...stamp, updatedAt: new Date() })
        .where(
          and(
            eq(bookings.id, row.id),
            isNull(stampField),
            eq(bookings.customerEmail, current.customerEmail),
          ),
        )
        .returning({ id: bookings.id });
      if (updated.length > 0) sent += 1;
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
        lte(bookings.scheduledStartAt, inOneHour),
      ),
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
        lte(bookings.scheduledStartAt, inOneDay),
      ),
    )
    .limit(BATCH_LIMIT);

  const hourly = await dispatchReminders(dueInOneHour, "booking_reminder_1h");
  const daily = await dispatchReminders(dueInOneDay, "booking_reminder_24h");

  return hourly + daily;
}
