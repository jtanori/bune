import { handleApi, json } from "../../_lib/http";
import { requireApiUser } from "../../_lib/auth";

export const GET = handleApi(async (request) => {
  const user = await requireApiUser(request);
  return json({ data: { user } });
});
