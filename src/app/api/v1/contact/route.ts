import { z } from "zod";
import { ContactMessageSchema, submitContactMessage } from "@/modules/contact/service";
import { resolveCommunicationsConsent } from "@/modules/compliance/communications-consent";
import { ApiError, handleApi, json, parseJsonBody } from "../_lib/http";

/**
 * Headless request body. Adds the two fields ISS-127 requires from a machine
 * caller: `consent` (a literal true, or the string forms a form post sends) and
 * the optional `locale` used to resolve the privacy version that is recorded.
 * The version is never accepted from the client — only the locale is, and the
 * server decides which document that locale resolves to.
 */
const ContactRequestSchema = ContactMessageSchema.extend({
  consent: z.union([z.literal(true), z.string().max(10)]).optional(),
  locale: z.enum(["en", "es-MX"]).optional(),
});

/**
 * POST /api/v1/contact (ISS-167, consent added by ISS-127).
 *
 * Persist-first: `202` means the enquiry is stored, not that mail left the box.
 * `503` is returned only when the row could not be written, because that is the
 * one case where the caller must retry. A notification failure is recorded on
 * the stored row (`notification_status = 'failed'`) and does not fail the
 * request — re-sending an enquiry that is already safe would be worse.
 *
 * `422 consent_required` is returned before the row is written when the caller
 * did not accept the privacy notice; the form and the API share the check.
 */
export const POST = handleApi(async (request) => {
  const input = await parseJsonBody(request, ContactRequestSchema);

  const consentVersion = (await resolveCommunicationsConsent(input.locale ?? "en")).version;

  let result;
  try {
    result = await submitContactMessage(
      {
        name: input.name,
        email: input.email,
        subject: input.subject,
        orderNumber: input.orderNumber,
        message: input.message,
      },
      {
        ip:
          request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
          request.headers.get("x-real-ip"),
        consent: input.consent,
        consentVersion,
      },
    );
  } catch {
    throw new ApiError(503, "contact_unavailable", "The contact inbox is temporarily unavailable");
  }

  if (result.status === "invalid") {
    throw new ApiError(422, "validation_error", "Contact message is invalid", result.fieldErrors);
  }

  if (result.status === "consent_required") {
    throw new ApiError(
      422,
      "consent_required",
      "Acceptance of the privacy notice is required to send a message",
    );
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
