import { DomainError } from "@/infrastructure/errors/domain-error";
import crypto from "node:crypto";
import { db } from "@/infrastructure/db/client";
import {
  collaboratorProfiles,
  collaboratorAvailability,
  availabilityExceptions,
  bookingConfigs,
  bookings,
  orders,
  users,
} from "@/infrastructure/db/schema";
import { eq, and, gte, lte, asc, inArray } from "drizzle-orm";
import {
  generateDailyTimeSlots,
  mergeCollaboratorSlots,
  type WeeklyAvailabilityRule,
  type AvailabilityExceptionRule,
  type ExistingBookingSlot,
} from "./slots";
import { generateJitsiMeetingDetails } from "./jitsi";
import { validateBookingStatusTransition } from "./state-machine";
import { rethrowBookingOverlap } from "./errors";
import { sendBookingEmail } from "./email";
import { createLogger } from "@/infrastructure/logging/logger";

const logger = createLogger("booking");

export function generateBookingNumber(): string {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `BK-${dateStr}-${rand}`;
}

function isDeadlockError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4; depth += 1) {
    if (!current || typeof current !== "object") return false;
    const candidate = current as { code?: unknown; cause?: unknown };
    if (candidate.code === "40P01") return true;
    current = candidate.cause;
  }
  return false;
}

function assertValidBookingWindow(startAt: Date, endAt: Date): void {
  if (
    !Number.isFinite(startAt.getTime()) ||
    !Number.isFinite(endAt.getTime()) ||
    endAt <= startAt
  ) {
    throw new DomainError("booking_conflict", "Selected time slot is no longer available.");
  }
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
    throw new DomainError(
      "not_found",
      `Booking configuration not found for variant '${params.variantId}'`,
    );
  }
  if (params.startDate > params.endDate) return [];

  // 1. Fetch active collaborators accepting bookings
  const profiles = await db
    .select({ userId: collaboratorProfiles.userId })
    .from(collaboratorProfiles)
    .innerJoin(users, eq(users.id, collaboratorProfiles.userId))
    .where(and(eq(collaboratorProfiles.isAcceptingBookings, true), eq(users.isActive, true)));

  const activeUserIds = profiles.map((p) => p.userId);
  if (activeUserIds.length === 0) return [];

  // Filter by requested collaborator if specific
  const targetCollaboratorIds = params.collaboratorId
    ? activeUserIds.filter((id) => id === params.collaboratorId)
    : activeUserIds;

  if (targetCollaboratorIds.length === 0) return [];

  // 2. Fetch weekly recurring availability
  const rulesData = await db.select().from(collaboratorAvailability);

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
    .where(
      and(
        gte(availabilityExceptions.endsAt, params.startDate),
        lte(availabilityExceptions.startsAt, params.endDate),
      ),
    );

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
    .select({
      collaboratorId: bookings.collaboratorId,
      scheduledStartAt: bookings.scheduledStartAt,
      scheduledEndAt: bookings.scheduledEndAt,
      status: bookings.status,
    })
    .from(bookings)
    .where(
      and(
        gte(bookings.scheduledEndAt, params.startDate),
        lte(bookings.scheduledStartAt, params.endDate),
        inArray(bookings.collaboratorId, targetCollaboratorIds),
        inArray(bookings.status, ["pending", "confirmed"]),
      ),
    );

  const existingBookings: ExistingBookingSlot[] = existingData
    .filter((b) => targetCollaboratorIds.includes(b.collaboratorId))
    .map((b) => ({
      collaboratorId: b.collaboratorId,
      scheduledStartAt: b.scheduledStartAt,
      scheduledEndAt: b.scheduledEndAt,
      status: b.status as ExistingBookingSlot["status"],
    }));

  // 5. Generate daily slots across the requested date window
  const allSlots = [];
  const currentDate = new Date(params.startDate);
  currentDate.setUTCHours(0, 0, 0, 0);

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

  const slotsInRange = allSlots.filter(
    (slot) => slot.start >= params.startDate && slot.end <= params.endDate,
  );
  return mergeCollaboratorSlots(slotsInRange);
}

export async function reserveSlotForCheckout(params: {
  variantId: string;
  customerId: string;
  scheduledStartAt: Date;
  scheduledEndAt: Date;
  collaboratorId?: string;
}) {
  assertValidBookingWindow(params.scheduledStartAt, params.scheduledEndAt);
  const config = await getBookingConfigForVariant(params.variantId);
  if (!config) throw new DomainError("not_found", "Booking config not found");
  if (
    params.scheduledEndAt.getTime() - params.scheduledStartAt.getTime() !==
    config.durationMinutes * 60_000
  ) {
    throw new DomainError("booking_conflict", "Selected time slot is no longer available.");
  }

  let assignedCollaboratorId = params.collaboratorId;

  // An explicit collaboratorId bypasses the availability list, so it must not
  // bypass the per-user preference.
  if (assignedCollaboratorId) {
    const [explicit] = await db
      .select({
        id: users.id,
        isAcceptingBookings: collaboratorProfiles.isAcceptingBookings,
        isActive: users.isActive,
      })
      .from(collaboratorProfiles)
      .innerJoin(users, eq(users.id, collaboratorProfiles.userId))
      .where(eq(collaboratorProfiles.userId, assignedCollaboratorId))
      .limit(1);
    if (!explicit?.isActive || !explicit.isAcceptingBookings) {
      throw new DomainError("not_found", "Collaborator is not available.");
    }
    assignedCollaboratorId = explicit.id;
  }

  // Revalidate availability for both auto-assignment and an explicitly chosen
  // collaborator. The explicit path must not bypass schedule or collision checks.
  const availableSlots = await getAvailableSlotsForVariant({
    variantId: params.variantId,
    startDate: new Date(params.scheduledStartAt.getTime() - 60000),
    endDate: new Date(params.scheduledEndAt.getTime() + 60000),
    ...(assignedCollaboratorId ? { collaboratorId: assignedCollaboratorId } : {}),
  });

  const matching = availableSlots.find(
    (s) =>
      s.start.getTime() === params.scheduledStartAt.getTime() &&
      s.end.getTime() === params.scheduledEndAt.getTime() &&
      (!assignedCollaboratorId || s.availableCollaboratorIds.includes(assignedCollaboratorId)),
  );

  if (!matching || matching.availableCollaboratorIds.length === 0) {
    throw new DomainError("booking_conflict", "Selected time slot is no longer available.");
  }
  if (!assignedCollaboratorId) assignedCollaboratorId = matching.availableCollaboratorIds[0]!;

  const bookingNumber = generateBookingNumber();

  let newBooking: typeof bookings.$inferSelect | undefined;
  try {
    [newBooking] = await db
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
  } catch (error) {
    if (isDeadlockError(error)) {
      let stillAvailable: boolean;
      try {
        const latestSlots = await getAvailableSlotsForVariant({
          variantId: params.variantId,
          startDate: new Date(params.scheduledStartAt.getTime() - 60_000),
          endDate: new Date(params.scheduledEndAt.getTime() + 60_000),
          collaboratorId: assignedCollaboratorId,
        });
        stillAvailable = latestSlots.some(
          (slot) =>
            slot.start.getTime() === params.scheduledStartAt.getTime() &&
            slot.end.getTime() === params.scheduledEndAt.getTime() &&
            slot.availableCollaboratorIds.includes(assignedCollaboratorId!),
        );
      } catch {
        rethrowBookingOverlap(error);
      }
      if (!stillAvailable) {
        throw new DomainError("booking_conflict", "Selected time slot is no longer available.");
      }
    }
    rethrowBookingOverlap(error);
  }

  if (!newBooking) throw new Error("Failed to reserve booking slot");
  return newBooking;
}

/**
 * Resolves the customer recipient for booking notifications: prefer the fields
 * on the booking row, then fall back to the linked order (guest email, or the
 * registered user's email) and finally the booking's own user — the same
 * resolution order `emailService.sendOrderConfirmation` uses. Returns null when
 * no address is resolvable; callers skip the send (best-effort).
 */
async function resolveBookingRecipient(
  booking: typeof bookings.$inferSelect,
): Promise<{ email: string; name: string } | null> {
  const name = booking.customerName ?? "Customer";

  if (booking.customerEmail) {
    return { email: booking.customerEmail, name };
  }

  if (booking.orderId) {
    const [order] = await db.select().from(orders).where(eq(orders.id, booking.orderId)).limit(1);
    if (order?.guestEmail) {
      return { email: order.guestEmail, name };
    }
    if (order?.userId) {
      const [orderUser] = await db.select().from(users).where(eq(users.id, order.userId)).limit(1);
      if (orderUser?.email) return { email: orderUser.email, name };
    }
  }

  if (booking.userId) {
    const [user] = await db.select().from(users).where(eq(users.id, booking.userId)).limit(1);
    if (user?.email) return { email: user.email, name };
  }

  return null;
}

/**
 * Best-effort lifecycle notification (ISS-103). A notification failure must
 * never roll back or fail an already-committed booking state change — the same
 * posture as the reminder job and `PaymentService`'s order-confirmation email.
 */
async function dispatchBookingLifecycleEmail(
  type: "booking_confirmed" | "booking_rescheduled" | "booking_cancelled",
  booking: typeof bookings.$inferSelect,
): Promise<void> {
  const recipient = await resolveBookingRecipient(booking);
  if (!recipient) {
    logger.warn("No customer email resolvable for booking; skipping notification", {
      bookingNumber: booking.bookingNumber,
      type,
    });
    return;
  }

  try {
    await sendBookingEmail({
      type,
      recipientEmail: recipient.email,
      recipientName: recipient.name,
      bookingNumber: booking.bookingNumber,
      scheduledStartAt: booking.scheduledStartAt,
      scheduledEndAt: booking.scheduledEndAt,
      meetingUrl: booking.meetingUrl ?? undefined,
      voiceOnlyUrl: booking.voiceOnlyUrl ?? undefined,
    });
  } catch (error) {
    logger.warn("Failed to send booking email", {
      bookingNumber: booking.bookingNumber,
      type,
      error,
    });
  }
}

export async function confirmBookingForOrder(bookingNumber: string, orderId: string) {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, bookingNumber))
    .limit(1);

  if (!booking) throw new DomainError("not_found", `Booking '${bookingNumber}' not found`);

  const meeting = generateJitsiMeetingDetails(booking.bookingNumber);

  let updated: typeof bookings.$inferSelect | undefined;
  try {
    [updated] = await db
      .update(bookings)
      .set({
        orderId,
        status: "confirmed",
        meetingUrl: meeting.meetingUrl,
        // Persist the generated meeting details on the row so later notifications
        // (reschedule, reminders) carry the same links (ISS-103).
        voiceOnlyUrl: meeting.voiceOnlyUrl,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, booking.id))
      .returning();
  } catch (error) {
    rethrowBookingOverlap(error);
  }

  if (updated) {
    await dispatchBookingLifecycleEmail("booking_confirmed", updated);
  }

  return updated;
}

/**
 * ISS-181 / ACCOUNT-AUDIT U-C03 — a customer may only act on their own
 * booking.
 *
 * This lives in the service, not in the calling actions, because the API
 * routes call the same functions. Defending in the action would leave the API
 * path protected only by accident, and the next caller would reopen the hole.
 *
 * Staff are exempt: they operate on bookings they are assigned, which is a
 * different, explicit permission that the caller's role already carries.
 * Denials reuse the same "Booking not found" message as a missing row so a
 * caller cannot probe which booking numbers exist.
 */
function assertBookingOwnership(
  booking: { userId: string | null },
  params: { userId: string; role: string },
): void {
  if (params.role !== "customer") return;
  if (booking.userId !== params.userId) {
    throw new DomainError("not_found", "Booking not found");
  }
}

export async function rescheduleBooking(params: {
  bookingNumber: string;
  newStartAt: Date;
  newEndAt: Date;
  userId: string;
  role: "customer" | "collaborator" | "admin" | "owner";
}) {
  assertValidBookingWindow(params.newStartAt, params.newEndAt);
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, params.bookingNumber))
    .limit(1);

  if (!booking) throw new DomainError("not_found", "Booking not found");
  assertBookingOwnership(booking, params);

  const transition = validateBookingStatusTransition(booking.status as any, "confirmed", {
    role: params.role,
    scheduledStartAt: booking.scheduledStartAt,
  });

  if (!transition.allowed) {
    throw new DomainError("booking_conflict", transition.reason || "Reschedule not allowed.");
  }

  let updated: typeof bookings.$inferSelect | undefined;
  try {
    [updated] = await db
      .update(bookings)
      .set({
        scheduledStartAt: params.newStartAt,
        scheduledEndAt: params.newEndAt,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, booking.id))
      .returning();
  } catch (error) {
    rethrowBookingOverlap(error);
  }

  if (updated) {
    await dispatchBookingLifecycleEmail("booking_rescheduled", updated);
  }

  return updated;
}

export async function cancelBooking(params: {
  bookingNumber: string;
  reason?: string;
  userId: string;
  role: "customer" | "collaborator" | "admin" | "owner";
}) {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, params.bookingNumber))
    .limit(1);

  if (!booking) throw new DomainError("not_found", "Booking not found");
  assertBookingOwnership(booking, params);

  const transition = validateBookingStatusTransition(booking.status as any, "cancelled", {
    role: params.role,
    scheduledStartAt: booking.scheduledStartAt,
  });

  if (!transition.allowed) {
    throw new DomainError("booking_conflict", transition.reason || "Cancellation not allowed.");
  }

  const [updated] = await db
    .update(bookings)
    .set({
      status: "cancelled",
      customerNotes: params.reason
        ? `Cancellation reason: ${params.reason}`
        : booking.customerNotes,
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, booking.id))
    .returning();

  if (updated) {
    await dispatchBookingLifecycleEmail("booking_cancelled", updated);
  }

  return updated;
}
