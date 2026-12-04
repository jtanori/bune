import { isStaff } from "@/modules/auth/permissions";

export type BookingStatus = "pending" | "confirmed" | "completed" | "cancelled" | "no_show";

export interface StateTransitionContext {
  role: "customer" | "collaborator" | "admin" | "owner" | "system";
  scheduledStartAt: Date;
  now?: Date;
}

export function validateBookingStatusTransition(
  currentStatus: BookingStatus,
  targetStatus: BookingStatus,
  context: StateTransitionContext
): { allowed: boolean; reason?: string } {
  const now = context.now || new Date();

  if (currentStatus === targetStatus) {
    return { allowed: true };
  }

  // Administrative staff (admin, owner) and the system actor have unrestricted
  // authority. `isStaff` is the single definition of "staff", so a future
  // privileged role only has to be added there to inherit this branch.
  if (isStaff(context.role) || context.role === "system") {
    return { allowed: true };
  }

  // Customer logic
  if (context.role === "customer") {
    if (targetStatus === "cancelled") {
      if (currentStatus !== "confirmed" && currentStatus !== "pending") {
        return { allowed: false, reason: "Can only cancel pending or confirmed bookings." };
      }
      const cutoffMs = 24 * 60 * 60 * 1000;
      if (context.scheduledStartAt.getTime() - now.getTime() < cutoffMs) {
        return { allowed: false, reason: "Bookings cannot be cancelled within 24 hours of session start." };
      }
      return { allowed: true };
    }
    return { allowed: false, reason: "Customers cannot perform this status transition." };
  }

  // Collaborator logic
  if (context.role === "collaborator") {
    if (currentStatus !== "confirmed") {
      return { allowed: false, reason: "Collaborators can only update confirmed bookings." };
    }
    if (targetStatus === "completed") {
      return { allowed: true };
    }
    if (targetStatus === "no_show") {
      const gracePeriodMs = 10 * 60 * 1000;
      if (now.getTime() < context.scheduledStartAt.getTime() + gracePeriodMs) {
        return { allowed: false, reason: "No-show can only be declared after 10 minutes past scheduled start time." };
      }
      return { allowed: true };
    }
    return { allowed: false, reason: "Collaborators can only set status to completed or no_show." };
  }

  return { allowed: false, reason: "Unauthorized transition." };
}
