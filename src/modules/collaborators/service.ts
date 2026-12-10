import { DomainError } from "@/infrastructure/errors/domain-error";
import { db } from "@/infrastructure/db/client";
import {
  users,
  orders,
  orderItems,
  orderAddresses,
  collaboratorProfiles,
  collaboratorAvailability,
  availabilityExceptions,
  bookings,
} from "@/infrastructure/db/schema";
import { eq, desc, and } from "drizzle-orm";
import { assertCan, isStaff } from "@/modules/auth/permissions";

export interface WeeklyWindowInput {
  dayOfWeek: number;
  startMinutes: number;
  endMinutes: number;
  isActive: boolean;
}

/**
 * Operational-only order view for Collaborators.
 * Explicitly excludes store revenue/financial totals and scopes strictly to assigned orders.
 */
export interface OperationalAssignedOrder {
  id: string;
  orderNumber: string;
  status: string;
  assignedToUserId: string | null;
  createdAt: Date;
  customerName: string;
  shippingCity: string;
  shippingCountry: string;
  items: {
    id: string;
    productTitle: string;
    variantName: string;
    sku: string;
    quantity: number;
  }[];
}

export class CollaboratorService {
  async ensureCollaboratorProfile(userId: string, fallbackName?: string) {
    const [existing] = await db
      .select()
      .from(collaboratorProfiles)
      .where(eq(collaboratorProfiles.userId, userId))
      .limit(1);

    if (existing) return existing;

    const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    const defaultName =
      fallbackName || (user?.email ? (user.email.split("@")[0] ?? "Collaborator") : "Collaborator");

    const [created] = await db
      .insert(collaboratorProfiles)
      .values({
        userId,
        displayName: defaultName,
        bio: "Session specialist & technical collaborator.",
        timezone: "America/New_York",
        isAcceptingBookings: true,
      })
      .returning();

    // Seed default Mon–Fri (1..5) 09:00 (540m) to 17:00 (1020m) availability if none exists
    const existingWindows = await db
      .select()
      .from(collaboratorAvailability)
      .where(eq(collaboratorAvailability.collaboratorId, userId));

    if (existingWindows.length === 0) {
      for (const day of [1, 2, 3, 4, 5]) {
        await db.insert(collaboratorAvailability).values({
          collaboratorId: userId,
          dayOfWeek: day,
          startMinutes: 540,
          endMinutes: 1020,
          isActive: true,
        });
      }
    }

    return created!;
  }

  async getCollaboratorProfile(userId: string) {
    const [profile] = await db
      .select()
      .from(collaboratorProfiles)
      .where(eq(collaboratorProfiles.userId, userId))
      .limit(1);
    return profile ?? null;
  }

  async updateCollaboratorProfile(
    userId: string,
    input: {
      displayName: string;
      bio?: string;
      timezone: string;
      isAcceptingBookings?: boolean;
    },
  ) {
    const existing = await this.ensureCollaboratorProfile(userId, input.displayName);
    const [updated] = await db
      .update(collaboratorProfiles)
      .set({
        displayName: input.displayName,
        bio: input.bio ?? null,
        timezone: input.timezone,
        isAcceptingBookings: input.isAcceptingBookings ?? existing.isAcceptingBookings,
        updatedAt: new Date(),
      })
      .where(eq(collaboratorProfiles.userId, userId))
      .returning();

    return updated!;
  }

  async getWeeklyAvailability(collaboratorId: string) {
    return db
      .select()
      .from(collaboratorAvailability)
      .where(eq(collaboratorAvailability.collaboratorId, collaboratorId));
  }

  async replaceWeeklyAvailability(collaboratorId: string, windows: WeeklyWindowInput[]) {
    await db
      .delete(collaboratorAvailability)
      .where(eq(collaboratorAvailability.collaboratorId, collaboratorId));

    if (windows.length > 0) {
      await db.insert(collaboratorAvailability).values(
        windows.map((w) => ({
          collaboratorId,
          dayOfWeek: w.dayOfWeek,
          startMinutes: w.startMinutes,
          endMinutes: w.endMinutes,
          isActive: w.isActive,
        })),
      );
    }
  }

  async getExceptions(collaboratorId: string, window?: { limit: number; offset: number }) {
    return db
      .select()
      .from(availabilityExceptions)
      .where(eq(availabilityExceptions.collaboratorId, collaboratorId))
      .orderBy(desc(availabilityExceptions.startsAt), desc(availabilityExceptions.id))
      .limit(window?.limit ?? 2147483647)
      .offset(window?.offset ?? 0);
  }

  async addException(
    collaboratorId: string,
    input: { startsAt: Date; endsAt: Date; type: "blocked" | "custom_open"; reason?: string },
  ) {
    const [created] = await db
      .insert(availabilityExceptions)
      .values({
        collaboratorId,
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        type: input.type,
        reason: input.reason ?? null,
      })
      .returning();
    return created!;
  }

  async removeException(collaboratorId: string, exceptionId: string) {
    await db
      .delete(availabilityExceptions)
      .where(
        and(
          eq(availabilityExceptions.id, exceptionId),
          eq(availabilityExceptions.collaboratorId, collaboratorId),
        ),
      );
  }

  /**
   * Returns strictly operational order data for orders assigned to this collaborator.
   * No monetary fields (subtotalInCents/totalInCents) or unassigned orders are returned.
   */
  async getAssignedOrdersForCollaborator(
    collaboratorId: string,
    window?: { limit: number; offset: number },
  ): Promise<OperationalAssignedOrder[]> {
    const assignedOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.assignedToUserId, collaboratorId))
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(window?.limit ?? 2147483647)
      .offset(window?.offset ?? 0);

    const results: OperationalAssignedOrder[] = [];

    for (const ord of assignedOrders) {
      const items = await db.select().from(orderItems).where(eq(orderItems.orderId, ord.id));

      const addresses = await db
        .select()
        .from(orderAddresses)
        .where(eq(orderAddresses.orderId, ord.id));

      const shipping = addresses[0];

      results.push({
        id: ord.id,
        orderNumber: ord.orderNumber,
        status: ord.status,
        assignedToUserId: ord.assignedToUserId ?? null,
        createdAt: ord.createdAt,
        customerName: shipping?.fullName ?? "Customer",
        shippingCity: shipping?.city ?? "-",
        shippingCountry: shipping?.country ?? "-",
        items: items.map((i) => ({
          id: i.id,
          productTitle: i.productTitle,
          variantName: i.variantName,
          sku: i.sku,
          quantity: i.quantity,
        })),
      });
    }

    return results;
  }

  async assignOrder(
    actor: { id: string; role: string },
    orderId: string,
    collaboratorId: string | null,
  ) {
    assertCan(actor, "orders:assign");

    const [updated] = await db
      .update(orders)
      .set({
        assignedToUserId: collaboratorId,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId))
      .returning();

    return updated!;
  }

  async updateAssignedOrderStatus(
    actor: { id: string; role: string },
    orderId: string,
    nextStatus: "paid" | "fulfilled" | "cancelled",
  ) {
    assertCan(actor, "orders:update_assigned");

    const [order] = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
    if (!order) {
      throw new DomainError("not_found", "Order not found");
    }

    if (!isStaff(actor.role) && order.assignedToUserId !== actor.id) {
      throw new DomainError("forbidden", "Forbidden: order is not assigned to this collaborator");
    }

    const [updated] = await db
      .update(orders)
      .set({
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(orders.id, orderId))
      .returning();

    return updated!;
  }

  async getCollaboratorSessions(
    collaboratorId: string,
    window?: { limit: number; offset: number },
  ) {
    return db
      .select()
      .from(bookings)
      .where(eq(bookings.collaboratorId, collaboratorId))
      .orderBy(desc(bookings.scheduledStartAt), desc(bookings.id))
      .limit(window?.limit ?? 2147483647)
      .offset(window?.offset ?? 0);
  }
}

export const collaboratorService = new CollaboratorService();
