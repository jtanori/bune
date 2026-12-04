import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { bookings } from "@/infrastructure/db/schema";
import { cancelBooking } from "@/modules/booking/service";
import { toBookingResponse } from "@/modules/api/projections";
import { ApiError, handleApi, json, parseJsonBody } from "../../../../_lib/http";
import { requireApiUser } from "../../../../_lib/auth";
import { isStaff } from "@/modules/auth/permissions";

const CancelSchema = z.object({ reason: z.string().trim().max(1000).optional() });

export const POST = handleApi<{ bookingNumber: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  const { bookingNumber } = await context.params;
  const input = await parseJsonBody(request, CancelSchema);

  const [booking] = await db
    .select()
    .from(bookings)
    .where(eq(bookings.bookingNumber, bookingNumber))
    .limit(1);

  if (!booking || (booking.userId !== user.id && !isStaff(user.role))) {
    throw new ApiError(404, "booking_not_found", `Booking '${bookingNumber}' not found`);
  }

  const updated = await cancelBooking({
    bookingNumber,
    reason: input.reason,
    userId: user.id,
    role: user.role,
  });
  if (!updated) {
    throw new ApiError(500, "booking_update_failed", "Booking could not be cancelled");
  }

  return json({ data: toBookingResponse(updated) });
});
