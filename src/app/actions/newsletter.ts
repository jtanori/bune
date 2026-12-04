"use server";

import { db } from "@/infrastructure/db/client";
import { newsletterSubscribers } from "@/infrastructure/db/schema";
import { normalizeNewsletterEmail } from "@/modules/marketing/newsletter";

/**
 * Newsletter lead capture (ISS-114, SEO-AC-04).
 *
 * Contract:
 * - Zod-validated email, normalized to lowercase before storage.
 * - Case-insensitive duplicate protection via the `lower(email)` unique
 *   index (migration 0005). The insert uses `ON CONFLICT DO NOTHING` — the
 *   no-op-on-conflict upsert shape — so a repeat signup is idempotent and
 *   never throws (no 500s); the returned row count distinguishes
 *   "subscribed" from "duplicate" atomically (race-free, no pre-SELECT).
 * - Honeypot: the hidden `website` field silently drops bot submissions —
 *   no row is written and the response mimics success so bots get no signal.
 * - Log hygiene: the email address is NEVER logged (PII rule).
 */
export interface NewsletterSubscribeResult {
  status: "subscribed" | "duplicate" | "invalid" | "error";
}

const HONEYPOT_FIELD = "website";

export async function subscribeNewsletterAction(
  formData: FormData,
): Promise<NewsletterSubscribeResult> {
  // Honeypot: humans never see this field; any value means "bot". Pretend
  // success and drop silently (no DB write, no log entry).
  const honeypot = formData.get(HONEYPOT_FIELD);
  if (typeof honeypot === "string" && honeypot.trim().length > 0) {
    return { status: "subscribed" };
  }

  const rawEmail = formData.get("email");
  const email = typeof rawEmail === "string" ? normalizeNewsletterEmail(rawEmail) : null;
  if (!email) {
    return { status: "invalid" };
  }

  const rawSource = formData.get("source");
  const source =
    (typeof rawSource === "string" && rawSource.trim().slice(0, 100)) || "footer";

  try {
    // Never log `email` — PII log-hygiene rule (ISS-114 security notes).
    const inserted = await db
      .insert(newsletterSubscribers)
      .values({ email, source })
      .onConflictDoNothing()
      .returning({ id: newsletterSubscribers.id });

    return inserted.length > 0 ? { status: "subscribed" } : { status: "duplicate" };
  } catch {
    // DB unreachable or constraint surprise: report a generic failure without
    // leaking internals (and without logging the address).
    return { status: "error" };
  }
}
