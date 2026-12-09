import { handleApi, json } from "../../_lib/http";
import { requireApiUser } from "../../_lib/auth";
import { buildAccountExport } from "@/modules/privacy/export";

export const dynamic = "force-dynamic";

/**
 * Data-subject access export (ISS-163 AC-1).
 *
 * Scoped to the authenticated user by id; there is no target-user parameter, so
 * an authenticated caller can never request someone else's bundle. Missing
 * authentication is a 401 (the API contract), not a 404.
 */
export const GET = handleApi(async (request) => {
  const user = await requireApiUser(request);
  const bundle = await buildAccountExport(user.id);

  // The session user exists by definition, but keep the failure explicit rather
  // than returning an empty bundle if the row disappears mid-request.
  if (!bundle) {
    return json(
      { error: { code: "account_not_found", message: "Account not found" } },
      { status: 404 },
    );
  }

  return json(bundle, {
    headers: {
      "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="account-export-${user.id}.json"`,
    },
  });
});
