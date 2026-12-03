import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { runMigrations } from "../../src/infrastructure/db/migrate";
import { runSeeds } from "../../src/infrastructure/db/seed";
import { db } from "../../src/infrastructure/db/client";
import { bookings, orders, users } from "../../src/infrastructure/db/schema";
import {
  confirmBookingForOrder,
  rescheduleBooking,
  cancelBooking,
} from "../../src/modules/booking/service";
import { getMailpitMessage, getMailpitMessages } from "../../src/modules/email/mailpit";

/**
 * ISS-103 AC-2/AC-3: the confirm / reschedule / cancel lifecycle paths deliver
 * real emails to Mailpit containing the booking number and the Jitsi meeting
 * link. Requires the Mailpit container (CI Gate 4 runs it); the transport is
 * the same one `tests/integration/email.test.ts` exercises.
 *
 * Fixtures are cleaned up in `afterAll` so repeated CI runs stay tidy
 * (pattern from `booking-reminders.test.ts`).
 */
const unique = Date.now();
const guestEmail = `booking-lifecycle-${unique}@commerce.local`;
const directEmail = `booking-direct-${unique}@commerce.local`;
const bookingNumber = `BK-EMAIL-${unique}`;
const directBookingNumber = `BK-DIRECT-${unique}`;
const orderNumber = `ORD-BOOKING-EMAIL-${unique}`;

const fixtureIds = {
  bookings: [] as string[],
  orders: [] as string[],
  users: [] as string[],
};
let orderId: string;
let collaboratorId: string;
let customerId: string;

async function findDelivered(subject: string, to: string) {
  // Generous limit: Gate 4 shares one Mailpit container across all integration
  // files, and the list endpoint is capped server-side by default.
  const inbox = await getMailpitMessages(1000);
  const summary = inbox.messages.find(
    (m) => m.Subject === subject && m.To.some((r) => r.Address === to)
  );
  if (!summary) return null;
  return getMailpitMessage(summary.ID);
}

function bodyOf(message: Awaited<ReturnType<typeof getMailpitMessage>>): string {
  if (!message) return "";
  return `${message.Text ?? ""}\n${message.HTML ?? ""}`;
}

beforeAll(async () => {
  await runMigrations();
  await runSeeds();

  const [collab] = await db
    .insert(users)
    .values({ email: `booking-email-collab-${unique}@example.com`, role: "collaborator" })
    .returning();
  const [cust] = await db
    .insert(users)
    .values({ email: `booking-email-cust-${unique}@example.com`, role: "customer" })
    .returning();
  collaboratorId = collab!.id;
  customerId = cust!.id;
  fixtureIds.users.push(collab!.id, cust!.id);

  const [order] = await db
    .insert(orders)
    .values({
      orderNumber,
      guestEmail,
      status: "paid",
      subtotalInCents: 7500,
      totalInCents: 7500,
    })
    .returning();
  orderId = order!.id;
  fixtureIds.orders.push(order!.id);

  const start = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  // Guest booking: no customer_email on the row — the recipient must be
  // resolved through the linked order's guest email (fallback path).
  const [guestBooking] = await db
    .insert(bookings)
    .values({
      bookingNumber,
      collaboratorId,
      status: "pending",
      scheduledStartAt: start,
      scheduledEndAt: new Date(start.getTime() + 30 * 60 * 1000),
    })
    .returning();
  fixtureIds.bookings.push(guestBooking!.id);

  // Second booking carrying customer_email on the row — proves row fields take
  // precedence over order/user lookups.
  const [directBooking] = await db
    .insert(bookings)
    .values({
      bookingNumber: directBookingNumber,
      collaboratorId,
      customerEmail: directEmail,
      customerName: "Direct Contact",
      status: "pending",
      scheduledStartAt: start,
      scheduledEndAt: new Date(start.getTime() + 60 * 60 * 1000),
    })
    .returning();
  fixtureIds.bookings.push(directBooking!.id);
});

afterAll(async () => {
  if (fixtureIds.bookings.length) {
    await db.delete(bookings).where(inArray(bookings.id, fixtureIds.bookings));
  }
  if (fixtureIds.orders.length) {
    await db.delete(orders).where(inArray(orders.id, fixtureIds.orders));
  }
  if (fixtureIds.users.length) {
    await db.delete(users).where(eq(users.id, fixtureIds.users[0]!));
    await db.delete(users).where(eq(users.id, fixtureIds.users[1]!));
  }
});

describe("Integration: Booking lifecycle emails via Mailpit (ISS-103)", () => {
  it("delivers confirmed/rescheduled/cancelled emails through the order guest-email fallback", async () => {
    // 1. Confirm — Jitsi links are generated, persisted, and emailed.
    const confirmed = await confirmBookingForOrder(bookingNumber, orderId);
    expect(confirmed?.status).toBe("confirmed");
    expect(confirmed?.meetingUrl).toContain("meet.jit.si");
    // ISS-103 persists the voice-only fallback on confirm so later
    // notifications carry it too.
    expect(confirmed?.voiceOnlyUrl).toContain("meet.jit.si");

    const confirmedMail = await findDelivered(`Booking confirmed (${bookingNumber})`, guestEmail);
    expect(confirmedMail).not.toBeNull();
    const confirmedBody = bodyOf(confirmedMail);
    expect(confirmedBody).toContain(bookingNumber);
    expect(confirmedBody).toContain("meet.jit.si");

    // 2. Reschedule — a customer may move a confirmed session (same-status
    //    transition is always allowed by the state machine).
    const newStart = new Date(Date.now() + 8 * 24 * 60 * 60 * 1000);
    const rescheduled = await rescheduleBooking({
      bookingNumber,
      newStartAt: newStart,
      newEndAt: new Date(newStart.getTime() + 30 * 60 * 1000),
      userId: customerId,
      role: "customer",
    });
    expect(rescheduled?.scheduledStartAt.getTime()).toBe(newStart.getTime());

    const rescheduledMail = await findDelivered(`Booking rescheduled (${bookingNumber})`, guestEmail);
    expect(rescheduledMail).not.toBeNull();
    const rescheduledBody = bodyOf(rescheduledMail);
    expect(rescheduledBody).toContain(bookingNumber);
    // The Jitsi link survives the reschedule (persisted at confirmation).
    expect(rescheduledBody).toContain("meet.jit.si");

    // 3. Cancel — allowed for a customer more than 24h before start.
    const cancelled = await cancelBooking({
      bookingNumber,
      role: "customer",
      userId: customerId,
    });
    expect(cancelled?.status).toBe("cancelled");

    const cancelledMail = await findDelivered(`Booking cancelled (${bookingNumber})`, guestEmail);
    expect(cancelledMail).not.toBeNull();
    expect(bodyOf(cancelledMail)).toContain(bookingNumber);
  }, 30000);

  it("prefers the booking row's customer email over order/user lookups", async () => {
    const cancelled = await cancelBooking({
      bookingNumber: directBookingNumber,
      role: "customer",
      userId: customerId,
    });
    expect(cancelled?.status).toBe("cancelled");

    const mail = await findDelivered(`Booking cancelled (${directBookingNumber})`, directEmail);
    expect(mail).not.toBeNull();
    expect(bodyOf(mail)).toContain("Direct Contact");
  }, 30000);
});