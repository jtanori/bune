import { db } from "@/infrastructure/db/client";
import { newsletterSubscribers } from "@/infrastructure/db/schema";
import { normalizeNewsletterEmail } from "./newsletter";

export type NewsletterSubscribeStatus = "subscribed" | "duplicate" | "invalid" | "error";

/**
 * Transport-neutral newsletter subscription (ISS-114 backend, ISS-119 API).
 * The server action and `/api/v1/newsletter` share this implementation.
 *
 * Case-insensitive dedupe relies on the `lower(email)` unique index and
 * `ON CONFLICT DO NOTHING`; the returned row count distinguishes
 * "subscribed" from "duplicate" atomically. The email is never logged.
 */
export async function subscribeToNewsletter(
  rawEmail: string,
  rawSource?: string
): Promise<NewsletterSubscribeStatus> {
  const email = normalizeNewsletterEmail(rawEmail);
  if (!email) return "invalid";

  const source = rawSource?.trim().slice(0, 100) || "footer";

  try {
    const inserted = await db
      .insert(newsletterSubscribers)
      .values({ email, source })
      .onConflictDoNothing()
      .returning({ id: newsletterSubscribers.id });

    return inserted.length > 0 ? "subscribed" : "duplicate";
  } catch {
    return "error";
  }
}
