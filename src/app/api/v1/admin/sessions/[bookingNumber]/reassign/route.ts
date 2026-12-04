import { z } from "zod";
import { reassignSession } from "@/modules/api/admin-sessions";
import { toAdminSessionResponse } from "@/modules/api/projections";
import { ApiError, handleApi, json, parseJsonBody } from "../../../../_lib/http";
import { requireApiUser, requireCapability } from "../../../../_lib/auth";

const ReassignSchema = z.object({ collaboratorId: z.string().uuid() });

export const POST = handleApi<{ bookingNumber: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "bookings:manage_all");
  const { bookingNumber } = await context.params;

  const input = await parseJsonBody(request, ReassignSchema);
  const result = await reassignSession(bookingNumber, input.collaboratorId);

  if ("error" in result) {
    if (result.error === "collaborator_not_found") {
      throw new ApiError(404, "collaborator_not_found", "Collaborator profile not found");
    }
    if (result.error === "invalid_collaborator") {
      throw new ApiError(
        422,
        "invalid_collaborator",
        "Assignee must be an active user with the collaborator role",
      );
    }
    throw new ApiError(404, "session_not_found", `Session '${bookingNumber}' not found`);
  }

  return json({ data: toAdminSessionResponse(result.booking) });
});
