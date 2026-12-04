"use server";

import { subscribeToNewsletter } from "@/modules/marketing/newsletter-service";

/**
 * Newsletter lead capture (ISS-114, SEO-AC-04).
 *
 * Contract:
 * - Zod-validated email, normalized to lowercase before storage.
 * - Case-insensitive duplicate protection via the `lower(email)` unique
 *   index (migration 0005) and `ON CONFLICT DO NOTHING` in the shared service.
 * - Honeypot: the hidden `website` field silently drops bot submissions —
 *   no row is written and the response mimics success so bots get no signal.
 * - Log hygiene: the email address is NEVER logged (PII rule).
 */
export interface NewsletterSubscribeResult {
  status: "subscribed" | "duplicate" | "invalid" | "error";
}

const HONEYPOT_FIELD = "website";

export async function subscribeNewsletterAction(
  formData: FormData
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

  const rawSource = formData.get("source");
  const source = typeof rawSource === "string" ? rawSource : undefined;

  return { status: await subscribeToNewsletter(rawEmail, source) };
}
