import { SESSION_COOKIE_NAME } from "@/modules/auth/service";
import { invalidateSession } from "@/modules/identity/service";
import { handleApi, json } from "../../_lib/http";
import { clearSessionCookie, readBearerToken } from "../../_lib/auth";

export const POST = handleApi(async (request) => {
  const token = readBearerToken(request) ?? request.cookies.get(SESSION_COOKIE_NAME)?.value ?? null;

  if (token) {
    await invalidateSession(token);
  }

  const response = json({ data: { ok: true } });
  clearSessionCookie(response);
  return response;
});
