import { z } from "zod";
import { getAvailableSlotsForVariant } from "@/modules/booking/service";
import { ApiError, handleApi, json } from "../../_lib/http";

const QuerySchema = z.object({
  variantId: z.string().uuid(),
  start: z.string().datetime({ offset: true }),
  end: z.string().datetime({ offset: true }),
  collaboratorId: z.string().uuid().optional(),
});

export const GET = handleApi(async (request) => {
  const url = new URL(request.url);
  const query = QuerySchema.parse(Object.fromEntries(url.searchParams));

  const startDate = new Date(query.start);
  const endDate = new Date(query.end);
  if (endDate < startDate) {
    throw new ApiError(400, "invalid_date_range", "end must be after start");
  }

  const slots = await getAvailableSlotsForVariant({
    variantId: query.variantId,
    startDate,
    endDate,
    collaboratorId: query.collaboratorId,
  });

  return json({
    data: slots.map((slot) => ({
      start: slot.start.toISOString(),
      end: slot.end.toISOString(),
      availableCollaboratorIds: slot.availableCollaboratorIds,
    })),
    meta: { count: slots.length },
  });
});
