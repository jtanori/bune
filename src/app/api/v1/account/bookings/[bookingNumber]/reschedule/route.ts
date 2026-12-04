import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { bookings } from "@/infrastructure/db/schema";
import { rescheduleBooking } from "@/modules/booking/service";
import { toBookingResponse } from "@/modules/api/projections";
import { ApiError, handleApi, json, parseJsonBody } from "../../../../_lib/http";
import { requireApiUser } from "../../../../_lib/auth";
import { isStaff } from "@/modules/auth/permissions";

const RescheduleSchema = z.object({
  scheduledStartAt: z.string().datetime({ offset: true }),
  scheduledEndAt: z.string().datetime({ offset: true }),
});

export const POST = handleApi<{ bookingNumber: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  const { bookingNumber } = await context.params;
  const input = await parseJsonBody(request, RescheduleSchema);

  const startAt = new Date(input.scheduledStartAt);
  const endAt = new Date(input.scheduledEndAt);
  if (endAt <= startAt) {
    throw new ApiError(400, "invalid_date_range", "scheduledEndAt must be after scheduledStartAt");
  }

  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, bookingNumber))
    .limit(1);

  if (!booking || (booking.userId !== user.id && !isStaff(user.role))) {
    throw new ApiError(404, "booking_not_found", `Booking '${bookingNumber}' not found`);
  }

  const updated = await rescheduleBooking({
    bookingNumber,
    newStartAt: startAt,
    newEndAt: endAt,
    userId: user.id,
    role: user.role,
  });
  if (!updated) {
    throw new ApiError(500, "booking_update_failed", "Booking could not be rescheduled");
  }

  return json({ data: toBookingResponse(updated) });
});
