import { createAuthorizedDownloadUrl, DOWNLOAD_TTL_SECONDS } from "@/modules/deliverables/download";
import { ApiError, handleApi, json } from "../../../../_lib/http";
import { requireApiUser } from "../../../../_lib/auth";

export const GET = handleApi<{ id: string }>(async (request, context) => {
  const user = await requireApiUser(request);
  const { id } = await context.params;

  let url: string | null;
  try {
    url = await createAuthorizedDownloadUrl(id, user);
  } catch {
    throw new ApiError(503, "download_unavailable", "Download unavailable");
  }
  if (!url) throw new ApiError(404, "deliverable_not_found", "Deliverable not found");
  return json({ data: { url, expiresInSeconds: DOWNLOAD_TTL_SECONDS } });
});
