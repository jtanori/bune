import { z } from "zod";
import { subscribeToNewsletter } from "@/modules/marketing/newsletter-service";
import { consentAccepted } from "@/modules/marketing/newsletter";
import { resolveCommunicationsConsent } from "@/modules/compliance/communications-consent";
import { ApiError, handleApi, json, parseJsonBody } from "../_lib/http";

const NewsletterSchema = z.object({
  email: z.string().trim().min(3).max(255).email(),
  source: z.string().trim().max(100).optional(),
  /** Honeypot field: any value is treated as a bot and dropped silently. */
  website: z.string().max(255).optional(),
  /**
   * Explicit consent (ISS-127 AC-05). `true` or the string forms a form post
   * sends (`"on"`, `"true"`, `"1"`, `"yes"`); anything else is a refusal.
   */
  consent: z.union([z.literal(true), z.string().max(10)]).optional(),
  /** Locale used to resolve the recorded privacy version; never a version. */
  locale: z.enum(["en", "es-MX"]).optional(),
});

export const POST = handleApi(async (request) => {
  const input = await parseJsonBody(request, NewsletterSchema);

  if (input.website && input.website.trim().length > 0) {
    return json({ data: { status: "subscribed" } }, { status: 202 });
  }

  if (!consentAccepted(input.consent)) {
    throw new ApiError(
      422,
      "consent_required",
      "Acceptance of the privacy notice is required to subscribe",
    );
  }

  const consent = await resolveCommunicationsConsent(input.locale ?? "en");
  const result = await subscribeToNewsletter({
    email: input.email,
    source: input.source,
    consentVersion: consent.version,
    fingerprint:
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip"),
  });

  if (result.status === "invalid") {
    throw new ApiError(400, "invalid_email", "A valid email address is required");
  }
  if (result.status === "rate_limited") {
    const retryAfterSeconds = Math.max(1, Math.ceil((result.retryAfterMs ?? 0) / 1000));
    throw new ApiError(429, "rate_limited", "Too many subscribe attempts", { retryAfterSeconds });
  }
  if (result.status === "error") {
    throw new ApiError(503, "newsletter_unavailable", "Newsletter signup is temporarily unavailable");
  }

  return json(
    { data: { status: result.status } },
    { status: result.status === "subscribed" ? 201 : 200 },
  );
});
