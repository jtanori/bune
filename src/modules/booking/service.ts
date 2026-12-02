import crypto from "node:crypto";
import { db } from "@/infrastructure/db/client";
import {
  collaboratorProfiles,
  collaboratorAvailability,
  availabilityExceptions,
  bookingConfigs,
  bookings,
  users,
} from "@/infrastructure/db/schema";
import { eq, and, gte, lte, asc } from "drizzle-orm";
import {
  generateDailyTimeSlots,
  mergeCollaboratorSlots,
  type WeeklyAvailabilityRule,
  type AvailabilityExceptionRule,
  type ExistingBookingSlot,
} from "./slots";
import { generateJitsiMeetingDetails } from "./jitsi";
import { validateBookingStatusTransition } from "./state-machine";
import { sendBookingEmail } from "./email";

export function generateBookingNumber(): string {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `BK-${dateStr}-${rand}`;
}

export async function getBookingConfigForVariant(variantId: string) {
  const [config] = await db
    .select()
    .from(bookingConfigs)
    .where(eq(bookingConfigs.variantId, variantId))
    .limit(1);

  return config || null;
}

export async function getAvailableSlotsForVariant(params: {
  variantId: string;
  startDate: Date;
  endDate: Date;
  collaboratorId?: string;
}) {
  const config = await getBookingConfigForVariant(params.variantId);
  if (!config) {
    throw new Error(`Booking configuration not found for variant '${params.variantId}'`);
  }

  // 1. Fetch active collaborators accepting bookings
  const profiles = await db
    .select({
      userId: collaboratorProfiles.userId,
      isAccepting: collaboratorProfiles.isAcceptingBookings,
    })
    .from(collaboratorProfiles)
    .where(eq(collaboratorProfiles.isAcceptingBookings, true));

  const activeUserIds = profiles.map((p) => p.userId);
  if (activeUserIds.length === 0) return [];

  // Filter by requested collaborator if specific
  const targetCollaboratorIds = params.collaboratorId
    ? activeUserIds.filter((id) => id === params.collaboratorId)
    : activeUserIds;

  if (targetCollaboratorIds.length === 0) return [];

  // 2. Fetch weekly recurring availability
  const rulesData = await db
    .select()
    .from(collaboratorAvailability);

  const rules: WeeklyAvailabilityRule[] = rulesData
    .filter((r) => targetCollaboratorIds.includes(r.collaboratorId))
    .map((r) => ({
      collaboratorId: r.collaboratorId,
      dayOfWeek: r.dayOfWeek,
      startMinutes: r.startMinutes,
      endMinutes: r.endMinutes,
    }));

  // 3. Fetch exceptions within the range
  const exceptionsData = await db
    .select()
    .from(availabilityExceptions)
    .where(and(gte(availabilityExceptions.endsAt, params.startDate), lte(availabilityExceptions.startsAt, params.endDate)));

  const exceptions: AvailabilityExceptionRule[] = exceptionsData
    .filter((e) => targetCollaboratorIds.includes(e.collaboratorId))
    .map((e) => ({
      collaboratorId: e.collaboratorId,
      startsAt: e.startsAt,
      endsAt: e.endsAt,
      type: e.type as "blocked" | "open",
    }));

  // 4. Fetch existing active bookings within the range
  const existingData = await db
    .select()
    .from(bookings)
    .where(and(gte(bookings.scheduledEndAt, params.startDate), lte(bookings.scheduledStartAt, params.endDate)));

  const existingBookings: ExistingBookingSlot[] = existingData
    .filter((b) => targetCollaboratorIds.includes(b.collaboratorId))
    .map((b) => ({
      collaboratorId: b.collaboratorId,
      scheduledStartAt: b.scheduledStartAt,
      scheduledEndAt: b.scheduledEndAt,
      status: b.status as any,
    }));

  // 5. Generate daily slots across the requested date window
  const allSlots = [];
  const currentDate = new Date(params.startDate);

  while (currentDate <= params.endDate) {
    const dailySlots = generateDailyTimeSlots({
      date: new Date(currentDate),
      durationMinutes: config.durationMinutes,
      bufferMinutes: config.bufferMinutes,
      rules,
      exceptions,
      existingBookings,
    });
    allSlots.push(...dailySlots);
    currentDate.setUTCDate(currentDate.getUTCDate() + 1);
  }

  return mergeCollaboratorSlots(allSlots);
}

export async function reserveSlotForCheckout(params: {
  variantId: string;
  customerId: string;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  collaboratorId?: string;
}) {
  const config = await getBookingConfigForVariant(params.variantId);
  if (!config) throw new Error("Booking config not found");

  let assignedCollaboratorId = params.collaboratorId;

  // Auto-assign collaborator if in 'any' mode
  if (!assignedCollaboratorId) {
    const availableSlots = await getAvailableSlotsForVariant({
      variantId: params.variantId,
      startDate: new Date(params.scheduledStartAt.getTime() - 60000),
      endDate: new Date(params.scheduledEndAt.getTime() + 60000),
    });

    const matching = availableSlots.find(
      (s) => s.start.getTime() === params.scheduledStartAt.getTime() && s.end.getTime() === params.scheduledEndAt.getTime()
    );

    if (!matching || matching.availableCollaboratorIds.length === 0) {
      throw new Error("Selected time slot is no longer available.");
    }
    assignedCollaboratorId = matching.availableCollaboratorIds[0]!;
  }

  const bookingNumber = generateBookingNumber();

  const [newBooking] = await db
    .insert(bookings)
    .values({
      bookingNumber,
      variantId: params.variantId,
      userId: params.customerId,
      collaboratorId: assignedCollaboratorId,
      status: "pending",
      scheduledStartAt: params.scheduledStartAt,
      scheduledEndAt: params.scheduledEndAt,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();

  if (!newBooking) throw new Error("Failed to reserve booking slot");
  return newBooking;
}

export async function confirmBookingForOrder(bookingNumber: string, orderId: string) {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, bookingNumber))
    .limit(1);

  if (!booking) throw new Error(`Booking '${bookingNumber}' not found`);

  const meeting = generateJitsiMeetingDetails(booking.bookingNumber);

  const [updated] = await db
    .update(bookings)
    .set({
      orderId,
      status: "confirmed",
      meetingUrl: meeting.meetingUrl,
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, booking.id))
    .returning();

  return updated;
}

export async function rescheduleBooking(params: {
  bookingNumber: string;
  newStartAt: Date;
  newEndAt: Date;
  userId: string;
  role: "customer" | "collaborator" | "admin";
}) {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, params.bookingNumber))
    .limit(1);

  if (!booking) throw new Error("Booking not found");

  const transition = validateBookingStatusTransition(booking.status as any, "confirmed", {
    role: params.role,
    scheduledStartAt: booking.scheduledStartAt,
  });

  if (!transition.allowed) {
    throw new Error(transition.reason || "Reschedule not allowed.");
  }

  const [updated] = await db
    .update(bookings)
    .set({
      scheduledStartAt: params.newStartAt,
      scheduledEndAt: params.newEndAt,
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, booking.id))
    .returning();

  return updated;
}

export async function cancelBooking(params: {
  bookingNumber: string;
  reason?: string;
  userId: string;
  role: "customer" | "collaborator" | "admin";
}) {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, params.bookingNumber))
    .limit(1);

  if (!booking) throw new Error("Booking not found");

  const transition = validateBookingStatusTransition(booking.status as any, "cancelled", {
    role: params.role,
    scheduledStartAt: booking.scheduledStartAt,
  });

  if (!transition.allowed) {
    throw new Error(transition.reason || "Cancellation not allowed.");
  }

  const [updated] = await db
    .update(bookings)
    .set({
      status: "cancelled",
      customerNotes: params.reason ? `Cancellation reason: ${params.reason}` : booking.customerNotes,
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, booking.id))
    .returning();

  return updated;
}
