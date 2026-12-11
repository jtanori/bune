import { and, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/infrastructure/db/client";
import { bookings, collaboratorProfiles, users } from "@/infrastructure/db/schema";
import {
  validateBookingStatusTransition,
  type BookingStatus,
} from "@/modules/booking/state-machine";
import { rethrowBookingOverlap } from "@/modules/booking/errors";

export const SessionStatusSchema = z.enum([
  "pending",
  "confirmed",
  "completed",
  "cancelled",
  "no_show",
]);

export const AdminSessionListQuerySchema = z.object({
  status: SessionStatusSchema.optional(),
  collaboratorId: z.string().uuid().optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export type AdminSessionListQuery = z.infer<typeof AdminSessionListQuerySchema>;

export function listSessionsForAdmin(options: AdminSessionListQuery) {
  const conditions: SQL[] = [];

  if (options.status) {
    conditions.push(eq(bookings.status, options.status));
  }
  if (options.collaboratorId) {
    conditions.push(eq(bookings.collaboratorId, options.collaboratorId));
  }
  if (options.from) {
    conditions.push(gte(bookings.scheduledStartAt, new Date(options.from)));
  }
  if (options.to) {
    conditions.push(lte(bookings.scheduledEndAt, new Date(options.to)));
  }

  return db
    .select()
    .from(bookings)
    .where(and(...conditions))
    .orderBy(desc(bookings.scheduledStartAt))
    .limit(Math.min(Math.max(options.limit ?? 50, 1), 200))
    .offset(Math.max(options.offset ?? 0, 0));
}

export async function getSessionForAdmin(bookingNumber: string) {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, bookingNumber))
    .limit(1);
  return booking ?? null;
}

export type UpdateSessionResult =
  | { booking: typeof bookings.$inferSelect }
  | { error: "not_found" }
  | { error: "transition_denied"; reason: string };

/**
 * Applies a status transition through the booking state machine (review
 * finding F7): collaborators may only move confirmed sessions to
 * completed/no_show, admins are unrestricted. The actor role is required so
 * the policy is enforced server-side, not by UI option lists.
 */
export async function updateSessionStatus(
  bookingNumber: string,
  status: z.infer<typeof SessionStatusSchema>,
  collaboratorNotes: string | undefined,
  actor: { role: "customer" | "collaborator" | "admin" | "owner" },
): Promise<UpdateSessionResult> {
  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, bookingNumber))
    .limit(1);
  if (!booking) {
    return { error: "not_found" };
  }

  const transition = validateBookingStatusTransition(booking.status as BookingStatus, status, {
    role: actor.role,
    scheduledStartAt: booking.scheduledStartAt,
  });
  if (!transition.allowed) {
    return { error: "transition_denied", reason: transition.reason ?? "Transition not allowed" };
  }

  let updated: typeof bookings.$inferSelect | undefined;
  try {
    [updated] = await db
      .update(bookings)
      .set({
        status,
        ...(collaboratorNotes === undefined ? {} : { collaboratorNotes }),
        updatedAt: new Date(),
      })
      .where(eq(bookings.bookingNumber, bookingNumber))
      .returning();
  } catch (error) {
    rethrowBookingOverlap(error);
  }
  return updated ? { booking: updated } : { error: "not_found" };
}

export async function reassignSession(bookingNumber: string, collaboratorId: string) {
  // Parity with the web `assignBookingAction`: the assignee must be an EXISTING,
  // ACTIVE user whose role is collaborator. A profile row alone is not enough —
  // deactivated or demoted users must not receive sessions through the API.
  const [target] = await db
    .select({ role: users.role, isActive: users.isActive })
    .from(collaboratorProfiles)
    .innerJoin(users, eq(users.id, collaboratorProfiles.userId))
    .where(eq(collaboratorProfiles.userId, collaboratorId))
    .limit(1);

  if (!target) {
    return { error: "collaborator_not_found" as const };
  }
  if (target.role !== "collaborator" || !target.isActive) {
    return { error: "invalid_collaborator" as const };
  }

  let updated: typeof bookings.$inferSelect | undefined;
  try {
    [updated] = await db
      .update(bookings)
      .set({ collaboratorId, updatedAt: new Date() })
      .where(eq(bookings.bookingNumber, bookingNumber))
      .returning();
  } catch (error) {
    rethrowBookingOverlap(error);
  }

  return updated ? { booking: updated } : { error: "session_not_found" as const };
}
