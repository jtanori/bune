/**
 * Marketing domain — newsletter helpers (ISS-114, Phase 2).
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
