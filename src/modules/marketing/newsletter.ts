/**
 * Marketing domain — newsletter helpers (ISS-114, ISS-127 Phase B).
 *
 * Pure functions only (no DB / Next imports) so they are unit-testable.
 */
import { z } from "zod";

/**
 * Newsletter email schema: trimmed, 3–255 chars, valid email shape.
 * Kept permissive on the local part (zod default) but bounded by the
 * `varchar(255)` column.
 */
export const newsletterEmailSchema = z.string().trim().min(3).max(255).email();

/**
 * Normalize a raw email for dedupe + storage: trim, lowercase.
 *
 * Storage canonicalizes case so the `lower(email)` unique index and the
 * application-level upsert agree on identity ("Foo@Example.com" and
 * "foo@example.com" are the same subscriber). Returns `null` when the input
 * is empty or fails schema validation.
 */
export function normalizeNewsletterEmail(raw: string): string | null {
  const parsed = newsletterEmailSchema.safeParse(raw);
  if (!parsed.success) return null;
  return parsed.data.toLowerCase();
}

export const NEWSLETTER_STATUSES = ["subscribed", "unsubscribed"] as const;
export type NewsletterStatus = (typeof NEWSLETTER_STATUSES)[number];

export function isNewsletterStatus(value: string | null | undefined): value is NewsletterStatus {
  return value === "subscribed" || value === "unsubscribed";
}

/** Submissions written before consent capture was enforced carry this version. */
export const LEGACY_CONSENT_VERSION = "legacy";

/**
 * Explicit consent is a required, literal `true` — the same rule checkout uses.
 * Parsing a checkbox that arrives as the string `"on"` is the caller's job
 * (form actions normalize first); this schema is the server-side boundary.
 */
export const newsletterConsentSchema = z.object({
  email: newsletterEmailSchema,
  consent: z.literal(true),
  source: z.string().trim().max(100).optional(),
});

/**
 * Normalizes a submitted consent field. Only the values a browser actually
 * sends for a checked checkbox count; anything else is a refusal, never a
 * default. Kept pure so both the server action and the API route share it.
 */
export function consentAccepted(raw: unknown): boolean {
  if (raw === true) return true;
  if (typeof raw !== "string") return false;
  const normalized = raw.trim().toLowerCase();
  return normalized === "on" || normalized === "true" || normalized === "1" || normalized === "yes";
}

/**
 * Human label for the subscriber lifecycle, used by the admin list and CSV.
 * Unknown values fall back to the stored string so a bad row is visible rather
 * than silently rendered as "subscribed".
 */
export function newsletterStatusLabel(status: string | null | undefined): string {
  if (status === "subscribed") return "subscribed";
  if (status === "unsubscribed") return "unsubscribed";
  return status?.trim() || "unknown";
}

/**
 * The next lifecycle state for an action on a current row. Used by the service
 * to decide whether a write is a no-op (so re-submitting an already-unsubscribed
 * link does not churn `updated_at`) and by the page to word the button.
 */
export function nextNewsletterStatus(
  current: string | null | undefined,
  action: "subscribe" | "unsubscribe",
): NewsletterStatus {
  if (action === "subscribe") return "subscribed";
  if (current === "subscribed") return "unsubscribed";
  return "unsubscribed";
}
