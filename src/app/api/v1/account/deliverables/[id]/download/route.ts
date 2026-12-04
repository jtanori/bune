import { deliverableService } from "@/modules/deliverables/service";
import { ApiError, handleApi, json } from "../../../../_lib/http";
import { requireApiUser } from "../../../../_lib/auth";
import { isStaff } from "@/modules/auth/permissions";

const DOWNLOAD_TTL_SECONDS = 3600;

export const GET = handleApi<{ id: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  const { id } = await context.params;

  const deliverable = await deliverableService.getDeliverable(id);
  if (!deliverable || (deliverable.userId !== user.id && !isStaff(user.role))) {
    throw new ApiError(404, "deliverable_not_found", `Deliverable '${id}' not found`);
  }

  const url = await deliverableService.getDownloadUrl(id, DOWNLOAD_TTL_SECONDS);
  return json({ data: { url, expiresInSeconds: DOWNLOAD_TTL_SECONDS } });
});
