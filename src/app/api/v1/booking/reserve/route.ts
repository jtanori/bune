import { z } from "zod";
import { reserveSlotForCheckout } from "@/modules/booking/service";
import { toBookingResponse } from "@/modules/api/projections";
import { ApiError, handleApi, json, parseJsonBody } from "../../_lib/http";
import { requireApiUser } from "../../_lib/auth";

const ReserveSchema = z.object({
  variantId: z.string().uuid(),
  scheduledStartAt: z.string().datetime({ offset: true }),
  scheduledEndAt: z.string().datetime({ offset: true }),
  collaboratorId: z.string().uuid().optional(),
});

export const POST = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const input = await parseJsonBody(request, ReserveSchema);

  const startAt = new Date(input.scheduledStartAt);
  const endAt = new Date(input.scheduledEndAt);
  if (endAt <= startAt) {
    throw new ApiError(400, "invalid_date_range", "scheduledEndAt must be after scheduledStartAt");
  }

  const booking = await reserveSlotForCheckout({
    variantId: input.variantId,
    customerId: user.id,
    scheduledStartAt: startAt,
    scheduledEndAt: endAt,
    collaboratorId: input.collaboratorId,
  });

  return json({ data: toBookingResponse(booking) }, { status: 201 });
});
