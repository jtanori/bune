import { collaboratorService } from "@/modules/collaborators/service";
import { AdminSessionListQuerySchema, listSessionsForAdmin } from "@/modules/api/admin-sessions";
import { toAdminSessionResponse } from "@/modules/api/projections";
import { handleApi, json } from "../../_lib/http";
import { requireApiUser, requireCapability } from "../../_lib/auth";

export const GET = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const url = new URL(request.url);
  const query = AdminSessionListQuerySchema.parse(Object.fromEntries(url.searchParams));

  if (user.role === "collaborator") {
    requireCapability(user, "bookings:manage_own_schedule");
    const own = await collaboratorService.getCollaboratorSessions(user.id);
    const filtered = query.status ? own.filter((booking) => booking.status === query.status) : own;
    return json({
      data: filtered.map(toAdminSessionResponse),
      meta: { count: filtered.length, scopedTo: "own" },
    });
  }

  requireCapability(user, "bookings:manage_all");
  const sessions = await listSessionsForAdmin(query);
  return json({
    data: sessions.map(toAdminSessionResponse),
    meta: { count: sessions.length, limit: query.limit ?? 50, offset: query.offset ?? 0 },
  });
});
