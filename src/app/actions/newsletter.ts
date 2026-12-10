"use server";

import { headers } from "next/headers";

import { subscribeToNewsletter } from "@/modules/marketing/newsletter-service";
import { consentAccepted } from "@/modules/marketing/newsletter";
import { resolveCommunicationsConsent } from "@/modules/compliance/communications-consent";

/**
 * Newsletter lead capture (ISS-114, consent and lifecycle added by ISS-127).
 *
 * Contract:
 * - Zod-validated email, normalized to lowercase before storage.
 * - Case-insensitive duplicate protection via the `lower(email)` unique
 *   index (migration 0005) and an `ON CONFLICT` upsert in the shared service.
 * - **Explicit consent is required.** The accepted privacy version is resolved
 *   server-side from the legal bundle and stored on the row; a missing
 *   checkbox is a refusal, not a default.
 * - Honeypot: the hidden `website` field silently drops bot submissions — no
 *   row is written and the response mimics success so bots get no signal.
 * - Rate limited by IP/email through the shared DB-backed limiter.
 * - Log hygiene: the email address is NEVER logged (PII rule).
 */
export interface NewsletterSubscribeResult {
  status:
    | "subscribed"
    | "resubscribed"
    | "duplicate"
    | "invalid"
    | "consent_required"
    | "rate_limited"
    | "error";
  /** Present when the caller should back off (rate limited). */
  retryAfterMs?: number;
}

const HONEYPOT_FIELD = "website";

export async function subscribeNewsletterAction(
  formData: FormData,
  locale: string = "en",
): Promise<NewsletterSubscribeResult> {
  // Honeypot: humans never see this field; any value means "bot". Pretend
  // success and drop silently (no DB write, no log entry).
  const honeypot = formData.get(HONEYPOT_FIELD);
  if (typeof honeypot === "string" && honeypot.trim().length > 0) {
    return { status: "subscribed" };
  }

  const rawEmail = formData.get("email");
  if (typeof rawEmail !== "string") {
    return { status: "invalid" };
  }

  if (!consentAccepted(formData.get("consent"))) {
    return { status: "consent_required" };
  }

  const rawSource = formData.get("source");
  const source = typeof rawSource === "string" ? rawSource : undefined;

  const requestHeaders = await headers();
  const ip =
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip") ||
    undefined;
  const consent = await resolveCommunicationsConsent(locale);
  return subscribeToNewsletter({
    email: rawEmail,
    fingerprint: ip,
    source,
    consentVersion: consent.version,
  });
}
