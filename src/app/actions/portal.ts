"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/infrastructure/db/client";
import { users, bookings, orders } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { hashPassword } from "@/modules/identity/password";
import { assertCan } from "@/modules/auth/permissions";
import { collaboratorService, WeeklyWindowInput } from "@/modules/collaborators/service";
import { defaultWorker } from "@/modules/jobs/worker";
import crypto from "crypto";

/**
 * Revalidate the admin order surfaces (list + detail, both locales) after an
 * order mutation. The detail route is keyed by orderNumber, so resolve it from
 * the orderId when available. Shared by assign/status actions (ISS-117).
 */
async function revalidateOrderSurfaces(orderId?: string): Promise<void> {
  for (const locale of ["en", "es-MX"]) {
    revalidatePath(`/${locale}/admin/orders`);
    revalidatePath(`/${locale}/admin/my-orders`);
  }
  if (orderId) {
    const [order] = await db
      .select({ orderNumber: orders.orderNumber })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    if (order) {
      for (const locale of ["en", "es-MX"]) {
        revalidatePath(`/${locale}/admin/orders/${order.orderNumber}`);
      }
    }
  }
}

export async function updateUserRoleAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "users:manage");

  const targetUserId = String(formData.get("userId") || "");
  const nextRole = String(formData.get("role") || "customer") as "customer" | "collaborator" | "admin";

  if (!targetUserId || !["customer", "collaborator", "admin"].includes(nextRole)) {
    return;
  }

  await db
    .update(users)
    .set({ role: nextRole as any, updatedAt: new Date() })
    .where(eq(users.id, targetUserId));

  if (nextRole === "collaborator" || nextRole === "admin") {
    await collaboratorService.ensureCollaboratorProfile(targetUserId);
  }

  revalidatePath("/en/admin/users");
  revalidatePath("/es-MX/admin/users");
}

export async function assignOrderAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "orders:assign");

  const orderId = String(formData.get("orderId") || "");
  const rawAssignee = String(formData.get("collaboratorId") || "").trim();
  const collaboratorId = rawAssignee === "" ? null : rawAssignee;

  if (!orderId || !actor) return;

  await collaboratorService.assignOrder(actor, orderId, collaboratorId);

  await revalidateOrderSurfaces(orderId);
}

export async function updateOrderStatusAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "orders:update_assigned");

  const orderId = String(formData.get("orderId") || "");
  const status = String(formData.get("status") || "fulfilled") as "paid" | "fulfilled" | "cancelled";

  if (!orderId || !actor) return;

  await collaboratorService.updateAssignedOrderStatus(actor, orderId, status);

  await revalidateOrderSurfaces(orderId);
}

export async function saveCollaboratorProfileAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "bookings:manage_own_schedule");
  if (!actor) return;

  const displayName = String(formData.get("displayName") || "Collaborator").trim();
  const bio = String(formData.get("bio") || "").trim();
  const timezone = String(formData.get("timezone") || "America/New_York").trim();
  const isAcceptingBookings = formData.get("isAcceptingBookings") === "on";

  await collaboratorService.updateCollaboratorProfile(actor.id, {
    displayName,
    bio,
    timezone,
    isAcceptingBookings,
  });

  revalidatePath("/en/admin/my-profile");
  revalidatePath("/es-MX/admin/my-profile");
  revalidatePath("/en/admin/my-calendar");
  revalidatePath("/es-MX/admin/my-calendar");
}

export async function saveCollaboratorAvailabilityAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "bookings:manage_own_schedule");
  if (!actor) return;

  const windows: WeeklyWindowInput[] = [];

  for (let day = 0; day <= 6; day++) {
    const enabled = formData.get(`day_${day}_enabled`) === "on";
    const startStr = String(formData.get(`day_${day}_start`) || "09:00");
    const endStr = String(formData.get(`day_${day}_end`) || "17:00");

    const [sh = 9, sm = 0] = startStr.split(":").map(Number);
    const [eh = 17, em = 0] = endStr.split(":").map(Number);
    const startMinutes = sh * 60 + sm;
    const endMinutes = eh * 60 + em;

    if (enabled && endMinutes > startMinutes) {
      windows.push({
        dayOfWeek: day,
        startMinutes,
        endMinutes,
        isActive: true,
      });
    }
  }

  await collaboratorService.replaceWeeklyAvailability(actor.id, windows);

  revalidatePath("/en/admin/my-calendar");
  revalidatePath("/es-MX/admin/my-calendar");
}

export async function addAvailabilityExceptionAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "bookings:manage_own_schedule");
  if (!actor) return;

  const dateStr = String(formData.get("date") || "").trim();
  const type = String(formData.get("type") || "blocked") as "blocked" | "custom_open";
  const reason = String(formData.get("reason") || "").trim();

  if (!dateStr) return;

  const startsAt = new Date(`${dateStr}T00:00:00.000Z`);
  const endsAt = new Date(`${dateStr}T23:59:59.999Z`);

  await collaboratorService.addException(actor.id, {
    startsAt,
    endsAt,
    type,
    reason,
  });

  revalidatePath("/en/admin/my-calendar");
  revalidatePath("/es-MX/admin/my-calendar");
}

export async function deleteAvailabilityExceptionAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "bookings:manage_own_schedule");
  if (!actor) return;

  const exceptionId = String(formData.get("exceptionId") || "");
  if (!exceptionId) return;

  await collaboratorService.removeException(actor.id, exceptionId);

  revalidatePath("/en/admin/my-calendar");
  revalidatePath("/es-MX/admin/my-calendar");
}

export async function updateBookingSessionStatusAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "bookings:conduct_session");
  if (!actor) return;

  const bookingId = String(formData.get("bookingId") || "");
  const status = String(formData.get("status") || "completed");
  const collaboratorNotes = String(formData.get("collaboratorNotes") || "").trim();

  if (!bookingId) return;

  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) return;

  if (actor.role !== "admin" && booking.collaboratorId !== actor.id) {
    throw new Error("Forbidden: session belongs to another collaborator");
  }

  await db
    .update(bookings)
    .set({
      status,
      collaboratorNotes: collaboratorNotes || booking.collaboratorNotes,
      updatedAt: new Date(),
    })
    .where(eq(bookings.id, bookingId));

  revalidatePath("/en/admin/my-sessions");
  revalidatePath("/es-MX/admin/my-sessions");
  revalidatePath("/en/admin/bookings");
  revalidatePath("/es-MX/admin/bookings");
}

export async function drainJobsAction(): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "jobs:manage");

  await defaultWorker.drainAllQueues();

  revalidatePath("/en/admin/jobs");
  revalidatePath("/es-MX/admin/jobs");
}

export async function changeCustomerPasswordAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  if (!actor) return;

  const newPassword = String(formData.get("newPassword") || "");
  if (newPassword.length < 8) return;

  const passwordHash = await hashPassword(newPassword);
  await db
    .update(users)
    .set({ passwordHash, updatedAt: new Date() })
    .where(eq(users.id, actor.id));

  revalidatePath("/en/account");
  revalidatePath("/es-MX/account");
}

export async function toggleCustomerMfaAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  if (!actor) return;

  const actionType = String(formData.get("mfaAction") || "enable");
  if (actionType === "enable") {
    const secret = crypto.randomBytes(16).toString("hex").toUpperCase();
    await db
      .update(users)
      .set({ mfaEnabled: true, mfaSecret: secret, updatedAt: new Date() })
      .where(eq(users.id, actor.id));
  } else {
    await db
      .update(users)
      .set({ mfaEnabled: false, mfaSecret: null, updatedAt: new Date() })
      .where(eq(users.id, actor.id));
  }

  revalidatePath("/en/account");
  revalidatePath("/es-MX/account");
}
