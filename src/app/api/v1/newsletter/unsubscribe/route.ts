import { confirmUnsubscribe, resolveUnsubscribeTarget } from "@/modules/marketing/unsubscribe-service";
import { ApiError, handleApi, json } from "../../_lib/http";

/**
 * Newsletter unsubscribe (ISS-127 AC-06).
 *
 * - `GET  /api/v1/newsletter/unsubscribe?token=…` **never mutates**. It verifies
 *   the token and reports whether it is usable, so a mail scanner prefetching
 *   links cannot unsubscribe anyone. This is the contract the human page relies
 *   on, made explicit for API clients too.
 * - `POST` performs the idempotent unsubscribe and returns 200. A second POST is
 *   still a 200 (`already_unsubscribed`).
 *
 * Token failures are 400 with a reason the caller can act on (`expired`,
 * `invalid`, `unavailable`), never 500: this endpoint is reachable from a link
 * in an email and must not look like a server fault.
 */
export const GET = handleApi(async (request) => {
  const token = new URL(request.url).searchParams.get("token");
  const target = resolveUnsubscribeTarget(token);
  if (target.kind === "valid") {
    return json({ data: { valid: true, email: target.maskedEmail } }, { status: 200 });
  }
  throw new ApiError(
    400,
    target.kind === "expired" ? "token_expired" : target.kind === "unavailable" ? "unsubscribe_unavailable" : "token_invalid",
    target.kind === "expired"
      ? "This unsubscribe link has expired"
      : target.kind === "unavailable"
        ? "Unsubscribe is not configured on this deployment"
        : "This unsubscribe link is not valid",
  );
});

export const POST = handleApi(async (request) => {
  const token =
    new URL(request.url).searchParams.get("token") ??
    (await request
      .clone()
      .json()
      .then((body: unknown) =>
        body && typeof body === "object" && "token" in body
          ? String((body as { token?: unknown }).token ?? "")
          : null,
      )
      .catch(() => null));

  const result = await confirmUnsubscribe({ token });
  switch (result.outcome) {
    case "unsubscribed":
      return json({ data: { status: "unsubscribed" } }, { status: 200 });
    case "already_unsubscribed":
      return json({ data: { status: "already_unsubscribed" } }, { status: 200 });
    case "not_found":
      // Not an error: the address is not on the list, which is the outcome the
      // visitor wanted. Saying "not found" would invite them to try again.
      return json({ data: { status: "unsubscribed" } }, { status: 200 });
    case "expired":
      throw new ApiError(400, "token_expired", "This unsubscribe link has expired");
    case "unavailable":
      throw new ApiError(503, "unsubscribe_unavailable", "Unsubscribe is not configured on this deployment");
    case "invalid":
      throw new ApiError(400, "token_invalid", "This unsubscribe link is not valid");
    default:
      throw new ApiError(503, "unsubscribe_failed", "The unsubscribe request could not be completed");
  }
});
