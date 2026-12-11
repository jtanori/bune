"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/infrastructure/db/client";
import { users, bookings, orders, jobs } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { getCurrentSessionToken, getCurrentUser } from "@/modules/auth/service";
import { revokeSessions } from "@/modules/auth/session-security";
import { hashPassword } from "@/modules/identity/password";
import { assertCan, isStaff, ASSIGNABLE_ROLES, type UserRole } from "@/modules/auth/permissions";
import {
  changeUserRole,
  OwnerGovernanceError,
  recordAuditEvent,
} from "@/modules/authorization/owner-governance";
import {
  validateBookingStatusTransition,
  type BookingStatus,
} from "@/modules/booking/state-machine";
import { rethrowBookingOverlap } from "@/modules/booking/errors";
import { DomainError } from "@/infrastructure/errors/domain-error";
import { collaboratorService, WeeklyWindowInput } from "@/modules/collaborators/service";
import { parseAvailabilityForm } from "@/modules/collaborators/availability-windows";
import { defaultWorker } from "@/modules/jobs/worker";
import "@/modules/jobs/register-handlers";
import { jobService } from "@/modules/jobs/service";
import { SKIPPED_BUDGET_ERROR } from "@/modules/ai-deliverables/service";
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

export async function revokeUserSessionsAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "users:manage");
  const userId = String(formData.get("userId") || "");
  if (!userId) throw new Error("User ID is required");
  const actorToken = await getCurrentSessionToken();
  await revokeSessions({ actor, actorToken, targetUserId: userId });
  revalidatePath("/en/admin/users");
  revalidatePath("/es-MX/admin/users");
}

export async function revokeAllSessionsAction(): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "users:manage");
  const actorToken = await getCurrentSessionToken();
  await revokeSessions({ actor, actorToken });
  revalidatePath("/en/admin/users");
  revalidatePath("/es-MX/admin/users");
}

export async function updateUserRoleAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "users:manage");
  if (!actor) return;

  const targetUserId = String(formData.get("userId") || "");
  const nextRole = String(formData.get("role") || "") as UserRole;

  if (!targetUserId || !ASSIGNABLE_ROLES.includes(nextRole)) {
    return;
  }

  const actorToken = await getCurrentSessionToken();

  try {
    await changeUserRole({
      actorUserId: actor.id,
      actorRole: actor.role,
      actorToken,
      targetUserId,
      nextRole,
    });
  } catch (error) {
    if (
      error instanceof OwnerGovernanceError &&
      (error.code === "forbidden" || error.code === "last_owner")
    ) {
      await recordAuditEvent({
        actorUserId: actor.id,
        action: "user.role_change_denied",
        entityType: "user",
        entityId: targetUserId,
        before: null,
        after: { attemptedRole: nextRole, reason: error.message },
      });
    }
    throw error;
  }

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
  const status = String(formData.get("status") || "fulfilled") as
    "paid" | "fulfilled" | "cancelled";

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
  const preferencePresent = formData.get("isAcceptingBookingsPresent") === "1";
  const isAcceptingBookings = preferencePresent
    ? formData.get("isAcceptingBookings") === "on"
    : undefined;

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

  // Parse and validate EVERY enabled day before touching storage.
  //
  // `replaceWeeklyAvailability` deletes all of a collaborator's rows and then
  // inserts what it is given, so a single bad value used to erase that day's
  // availability silently (the old code only pushed a window when
  // `end > start`, and dropped the day otherwise). A malformed entry is a
  // correctable input error, not a reason to delete a schedule.
  const { windows, invalidDays } = parseAvailabilityForm(formData);

  if (invalidDays.length > 0) {
    // Nothing has been written. Leave the saved schedule exactly as it was and
    // surface which days need fixing.
    throw new Error(
      `Invalid availability for ${invalidDays.join(", ")}: use HH:MM with the end after the start`,
    );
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

async function performUpdateBookingSessionStatusAction(
  formData: FormData,
): Promise<void | "booking_conflict"> {
  const actor = await getCurrentUser();
  assertCan(actor, "bookings:conduct_session");
  if (!actor) return;

  const bookingId = String(formData.get("bookingId") || "");
  const status = String(formData.get("status") || "completed");
  const collaboratorNotes = String(formData.get("collaboratorNotes") || "").trim();

  if (!bookingId) return;

  const BOOKING_STATUSES: BookingStatus[] = [
    "pending",
    "confirmed",
    "completed",
    "cancelled",
    "no_show",
  ];
  if (!BOOKING_STATUSES.includes(status as BookingStatus)) {
    throw new Error(`Invalid booking status: ${status}`);
  }

  const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
  if (!booking) return;

  if (!isStaff(actor.role) && booking.collaboratorId !== actor.id) {
    throw new Error("Forbidden: session belongs to another collaborator");
  }

  // The booking state machine owns transition policy (review finding F7):
  // collaborators may only move confirmed sessions to completed/no_show,
  // admins are unrestricted. Previously this action wrote any status string
  // straight to the column.
  const transition = validateBookingStatusTransition(
    booking.status as BookingStatus,
    status as BookingStatus,
    { role: actor.role, scheduledStartAt: booking.scheduledStartAt },
  );
  if (!transition.allowed) {
    throw new Error(transition.reason ?? "Transition not allowed");
  }

  try {
    await db
      .update(bookings)
      .set({
        status,
        collaboratorNotes: collaboratorNotes || booking.collaboratorNotes,
        updatedAt: new Date(),
      })
      .where(eq(bookings.id, bookingId));
  } catch (error) {
    try {
      rethrowBookingOverlap(error);
    } catch (mappedError) {
      if (mappedError instanceof DomainError && mappedError.code === "booking_conflict") {
        return "booking_conflict";
      }
      throw mappedError;
    }
  }

  revalidatePath("/en/admin/my-sessions");
  revalidatePath("/es-MX/admin/my-sessions");
  revalidatePath("/en/admin/bookings");
  revalidatePath("/es-MX/admin/bookings");
  revalidatePath("/en/admin/sessions");
  revalidatePath("/es-MX/admin/sessions");
}

/** Admin sessions form variant returns a stable conflict code for inline feedback. */
export async function updateBookingSessionStatusAction(
  formData: FormData,
): Promise<void | "booking_conflict"> {
  return performUpdateBookingSessionStatusAction(formData);
}

/** Collaborator portal keeps its existing void form-action contract. */
export async function updateCollaboratorBookingSessionStatusAction(
  formData: FormData,
): Promise<void> {
  const result = await performUpdateBookingSessionStatusAction(formData);
  if (result === "booking_conflict") {
    throw new DomainError("booking_conflict", "Selected time slot is no longer available.");
  }
}

/**
 * Assign or reassign a booking session to a collaborator
 * (ISS-117 DASH-P2-AC-01). Admin-only (`bookings:manage_all`); the assignee
 * must be an active collaborator. Sessions carry no monetary fields — the
 * surface is operational by construction (DASH-P23-AC-04).
 */
export async function assignBookingAction(formData: FormData): Promise<void | "booking_conflict"> {
  const actor = await getCurrentUser();
  assertCan(actor, "bookings:manage_all");

  const bookingId = String(formData.get("bookingId") || "");
  const collaboratorId = String(formData.get("collaboratorId") || "");
  if (!bookingId || !collaboratorId) {
    throw new Error("bookingId and collaboratorId are required");
  }

  const [target] = await db
    .select({ id: users.id, role: users.role, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, collaboratorId))
    .limit(1);
  if (!target || target.role !== "collaborator" || !target.isActive) {
    throw new Error("Forbidden: assignee must be an active collaborator");
  }

  try {
    await db
      .update(bookings)
      .set({ collaboratorId, updatedAt: new Date() })
      .where(eq(bookings.id, bookingId));
  } catch (error) {
    try {
      rethrowBookingOverlap(error);
    } catch (mappedError) {
      if (mappedError instanceof DomainError && mappedError.code === "booking_conflict") {
        return "booking_conflict";
      }
      throw mappedError;
    }
  }

  revalidatePath("/en/admin/sessions");
  revalidatePath("/es-MX/admin/sessions");
  revalidatePath("/en/admin/my-sessions");
  revalidatePath("/es-MX/admin/my-sessions");
}

/**
 * Retry a failed job by re-enqueueing it through the existing jobs service
 * (ISS-117 DASH-P3-AC-01): a fresh pending job row is created with the
 * failed job's queue/name/payload and a full attempt budget. The failed
 * record is retained for audit — no new queue semantics. Admin-only
 * (`jobs:manage`).
 */
export async function retryJobAction(formData: FormData): Promise<void> {
  const actor = await getCurrentUser();
  assertCan(actor, "jobs:manage");

  const jobId = String(formData.get("jobId") || "");
  if (!jobId) {
    throw new Error("jobId is required");
  }

  const [job] = await db.select().from(jobs).where(eq(jobs.id, jobId)).limit(1);
  if (!job) {
    throw new Error("Job not found");
  }
  if (job.status !== "failed") {
    throw new Error("Only failed jobs can be retried");
  }

  // ISS-157: a budget refusal is terminal by design. Re-enqueueing it here would
  // bypass the spend cap; the operator must raise the budget instead.
  if (job.lastError?.startsWith(SKIPPED_BUDGET_ERROR)) {
    throw new Error(
      `Job ${job.id} was skipped for LLM budget reasons and must not be retried; raise LLM_DAILY_TOKEN_BUDGET or LLM_MAX_TOKENS_PER_ORDER instead.`,
    );
  }

  await jobService.enqueue(job.queue, job.name, job.payload);

  revalidatePath("/en/admin/jobs");
  revalidatePath("/es-MX/admin/jobs");
  revalidatePath("/en/admin");
  revalidatePath("/es-MX/admin");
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
  await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(eq(users.id, actor.id));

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
