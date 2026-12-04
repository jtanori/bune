import { and, desc, eq, gte, lte, type SQL } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/infrastructure/db/client";
import { bookings, collaboratorProfiles } from "@/infrastructure/db/schema";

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

export async function updateSessionStatus(
  bookingNumber: string,
  status: z.infer<typeof SessionStatusSchema>,
  collaboratorNotes?: string,
) {
  const [updated] = await db
    .update(bookings)
    .set({
      status,
      ...(collaboratorNotes === undefined ? {} : { collaboratorNotes }),
      updatedAt: new Date(),
    })
    .where(eq(bookings.bookingNumber, bookingNumber))
    .returning();
  return updated ?? null;
}

export async function reassignSession(bookingNumber: string, collaboratorId: string) {
  const [profile] = await db
    .select({ userId: collaboratorProfiles.userId })
    .from(collaboratorProfiles)
    .where(eq(collaboratorProfiles.userId, collaboratorId))
    .limit(1);

  if (!profile) {
    return { error: "collaborator_not_found" as const };
  }

  const [updated] = await db
    .update(bookings)
    .set({ collaboratorId, updatedAt: new Date() })
    .where(eq(bookings.bookingNumber, bookingNumber))
    .returning();

  return updated ? { booking: updated } : { error: "session_not_found" as const };
}
