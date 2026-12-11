import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { bookings, users } from "@/infrastructure/db/schema";
import { processUpcomingBookingReminders } from "@/modules/booking/jobs";

const unique = Date.now();
const ids: string[] = [];
let userId: string;

async function createBooking(suffix: string, startsInMs: number) {
  const start = new Date(Date.now() + startsInMs);
  const [row] = await db
    .insert(bookings)
    .values({
      bookingNumber: `BK-REM-${unique}-${suffix}`,
      collaboratorId: userId,
      customerEmail: `reminder-${suffix}-${unique}@example.com`,
      customerName: "Reminder Test",
      status: "confirmed",
      scheduledStartAt: start,
      scheduledEndAt: new Date(start.getTime() + 30 * 60 * 1000),
      meetingUrl: "https://meet.jit.si/reminder-test",
      updatedAt: new Date(),
    })
    .returning({ id: bookings.id });
  ids.push(row!.id);
  return row!.id;
}

beforeAll(async () => {
  const [user] = await db
    .insert(users)
    .values({
      email: `reminders-${unique}@example.com`,
      passwordHash: "dummy",
      role: "collaborator",
    })
    .returning({ id: users.id });
  userId = user!.id;

  await createBooking("24h", 23.5 * 60 * 60 * 1000);
  await createBooking("1h", 50 * 60 * 1000);
  await createBooking("short", 10 * 60 * 1000);
});

afterAll(async () => {
  if (ids.length) await db.delete(bookings).where(inArray(bookings.id, ids));
  await db.delete(users).where(eq(users.id, userId));
});

describe("Integration: Booking reminder sweep", () => {
  it("stamps and sends 24h and 1h reminders exactly once", async () => {
    const first = await processUpcomingBookingReminders();
    expect(first).toBeGreaterThanOrEqual(3);

    const rows = await db
      .select({
        id: bookings.id,
        reminder24hSentAt: bookings.reminder24hSentAt,
        reminder1hSentAt: bookings.reminder1hSentAt,
      })
      .from(bookings)
      .where(inArray(bookings.id, ids));

    const byId = new Map(rows.map((r) => [r.id, r]));
    const [in24h, in1h, short] = ids;

    expect(byId.get(in24h!)?.reminder24hSentAt).not.toBeNull();
    expect(byId.get(in24h!)?.reminder1hSentAt).toBeNull();
    expect(byId.get(in1h!)?.reminder1hSentAt).not.toBeNull();
    expect(byId.get(short!)?.reminder1hSentAt).not.toBeNull();
    // Edge case: a booking created under 1h before start never receives the 24h reminder.
    expect(byId.get(short!)?.reminder24hSentAt).toBeNull();

    const stampsBefore = rows.map(
      (r) => `${r.id}:${r.reminder24hSentAt?.getTime()}:${r.reminder1hSentAt?.getTime()}`,
    );
    await processUpcomingBookingReminders();
    const after = await db
      .select({
        id: bookings.id,
        reminder24hSentAt: bookings.reminder24hSentAt,
        reminder1hSentAt: bookings.reminder1hSentAt,
      })
      .from(bookings)
      .where(inArray(bookings.id, ids));
    const stampsAfter = after.map(
      (r) => `${r.id}:${r.reminder24hSentAt?.getTime()}:${r.reminder1hSentAt?.getTime()}`,
    );
    expect(stampsAfter.sort()).toEqual(stampsBefore.sort());
  }, 30000);
});
