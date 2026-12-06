import { ContactMessageSchema, submitContactMessage } from "@/modules/contact/service";
import { ApiError, handleApi, json, parseJsonBody } from "../_lib/http";

/**
 * POST /api/v1/contact (ISS-167).
 *
 * Persist-first: `202` means the enquiry is stored, not that mail left the box.
 * `503` is returned only when the row could not be written, because that is the
 * one case where the caller must retry. A notification failure is recorded on
 * the stored row (`notification_status = 'failed'`) and does not fail the
 * request — re-sending an enquiry that is already safe would be worse.
 */
export const POST = handleApi(async (request) => {
  const input = await parseJsonBody(request, ContactMessageSchema);

  let result;
  try {
    result = await submitContactMessage(input, {
      ip:
        request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
        request.headers.get("x-real-ip"),
    });
  } catch {
    throw new ApiError(503, "contact_unavailable", "The contact inbox is temporarily unavailable");
  }

  if (result.status === "invalid") {
    throw new ApiError(422, "validation_error", "Contact message is invalid", result.fieldErrors);
  }

  if (result.status === "dropped") {
    // Rate limited: the limiter supplies the window; a honeypot trip never
    // reaches this branch with a retry window and is reported as accepted.
    if (result.retryAfterMs) {
      const retryAfterSeconds = Math.max(1, Math.ceil(result.retryAfterMs / 1000));
      throw new ApiError(429, "rate_limited", "Too many contact messages", {
        retryAfterSeconds,
      });
    }
    return json({ data: { accepted: true } }, { status: 202 });
  }

  return json(
    {
      data: {
        accepted: true,
        id: result.id,
        notified: result.status === "stored",
      },
    },
    { status: 202 },
  );
});
