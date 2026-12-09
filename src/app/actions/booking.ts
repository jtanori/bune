"use server";

import { DomainError } from "@/infrastructure/errors/domain-error";
import { getCurrentUser } from "@/modules/auth/service";
import {
  getAvailableSlotsForVariant,
  reserveSlotForCheckout,
  cancelBooking,
  rescheduleBooking,
} from "@/modules/booking/service";

export async function getAvailableBookingSlotsAction(
  variantId: string,
  startDateIso: string,
  endDateIso: string,
) {
  try {
    const slots = await getAvailableSlotsForVariant({
      variantId,
      startDate: new Date(startDateIso),
      endDate: new Date(endDateIso),
    });

    return {
      success: true,
      slots: slots.map((s) => ({
        start: s.start.toISOString(),
        end: s.end.toISOString(),
        availableCollaboratorIds: s.availableCollaboratorIds,
      })),
    };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof DomainError ? error.publicMessage : "Failed to fetch slots",
      slots: [],
    };
  }
}

export async function reserveBookingSlotAction(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) {
    return { success: false, error: "Please log in to reserve a booking session." };
  }

  const variantId = formData.get("variantId")?.toString();
  const startIso = formData.get("start")?.toString();
  const endIso = formData.get("end")?.toString();

  if (!variantId || !startIso || !endIso) {
    return { success: false, error: "Missing required booking details." };
  }

  try {
    const booking = await reserveSlotForCheckout({
      variantId,
      customerId: user.id,
      scheduledStartAt: new Date(startIso),
      scheduledEndAt: new Date(endIso),
    });

    return { success: true, bookingNumber: booking.bookingNumber };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof DomainError ? error.publicMessage : "Slot reservation failed.",
    };
  }
}

export async function customerCancelBookingAction(bookingNumber: string, reason?: string) {
  const user = await getCurrentUser();
  if (!user) return { success: false, error: "Unauthorized" };

  try {
    await cancelBooking({
      bookingNumber,
      reason,
      userId: user.id,
      role: user.role,
    });
    return { success: true };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof DomainError ? error.publicMessage : "Cancellation failed.",
    };
  }
}

export async function customerRescheduleBookingAction(
  bookingNumber: string,
  newStartIso: string,
  newEndIso: string,
) {
  const user = await getCurrentUser();
  if (!user) return { success: false, error: "Unauthorized" };

  try {
    await rescheduleBooking({
      bookingNumber,
      newStartAt: new Date(newStartIso),
      newEndAt: new Date(newEndIso),
      userId: user.id,
      role: user.role,
    });
    return { success: true };
  } catch (error: unknown) {
    return {
      success: false,
      error: error instanceof DomainError ? error.publicMessage : "Reschedule failed.",
    };
  }
}
