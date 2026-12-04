import { z } from "zod";
import {
  SessionStatusSchema,
  getSessionForAdmin,
  updateSessionStatus,
} from "@/modules/api/admin-sessions";
import { toAdminSessionResponse } from "@/modules/api/projections";
import { ApiError, handleApi, json, parseJsonBody } from "../../../_lib/http";
import { requireApiUser, requireCapability } from "../../../_lib/auth";
import { isStaff } from "@/modules/auth/permissions";

const UpdateSessionSchema = z.object({
  status: SessionStatusSchema,
  collaboratorNotes: z.string().trim().max(5000).optional(),
});

export const GET = handleApi<{ bookingNumber: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  const { bookingNumber } = await context.params;

  const booking = await getSessionForAdmin(bookingNumber);
  if (!booking) {
    throw new ApiError(404, "session_not_found", `Session '${bookingNumber}' not found`);
  }

  if (user.role === "collaborator") {
    requireCapability(user, "bookings:conduct_session");
    if (booking.collaboratorId !== user.id) {
      throw new ApiError(404, "session_not_found", `Session '${bookingNumber}' not found`);
    }
  } else {
    requireCapability(user, "bookings:manage_all");
  }

  return json({ data: toAdminSessionResponse(booking) });
});

export const PATCH = handleApi<{ bookingNumber: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  requireCapability(user, "bookings:conduct_session");
  const { bookingNumber } = await context.params;

  const booking = await getSessionForAdmin(bookingNumber);
  if (!booking) {
    throw new ApiError(404, "session_not_found", `Session '${bookingNumber}' not found`);
  }
  if (!isStaff(user.role) && booking.collaboratorId !== user.id) {
    throw new ApiError(403, "forbidden", "Session belongs to another collaborator");
  }

  const input = await parseJsonBody(request, UpdateSessionSchema);
  const result = await updateSessionStatus(bookingNumber, input.status, input.collaboratorNotes, {
    role: user.role,
  });
  if ("error" in result) {
    if (result.error === "not_found") {
      throw new ApiError(404, "session_not_found", `Session '${bookingNumber}' not found`);
    }
    throw new ApiError(422, "transition_denied", result.reason);
  }

  return json({ data: toAdminSessionResponse(result.booking) });
});
