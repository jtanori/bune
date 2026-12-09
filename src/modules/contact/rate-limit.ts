/**
 * Rate-limit policy for public contact submissions (ISS-167, ISS-127 AC-12).
 *
 * The counter now lives in PostgreSQL (`rate_limit_buckets`), shared with the
 * newsletter, so every instance agrees on the count. This module keeps the
 * *fingerprint* policy here because it is pure and the DB-backed increment is in
 * `modules/rate-limit/service.ts`:
 *
 * - The fingerprint is a coarse client address when the transport can see one,
 *   otherwise the submitted email. It is never stored on the message row (PII
 *   rule) — only as a limiter key, which is an operational counter.
 * - The window and ceiling come from `RATE_LIMIT_WINDOWS.contact`, so the two
 *   public forms cannot drift apart.
 *
 * There is deliberately no `contactRateLimitKey` helper: the key is derived in
 * one place (`modules/rate-limit/buckets.ts`, which hashes the fingerprint), and
 * a second, cleartext-producing variant is how a bucket ends up holding a
 * customer address.
 */

import { RATE_LIMIT_WINDOWS } from "@/modules/rate-limit/buckets";

export const CONTACT_RATE_LIMIT_WINDOW_MS = RATE_LIMIT_WINDOWS.contact.windowMs;
export const CONTACT_RATE_LIMIT_MAX_ATTEMPTS = RATE_LIMIT_WINDOWS.contact.max;

export interface ContactRateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
  remaining: number;
}

/**
 * Coarse fingerprint for a submission: the client address when the transport
 * can see it, otherwise the submitted email. Route handlers pass the forwarded
 * address; server actions pass the email because they cannot read the request
 * headers reliably.
 */
export function contactFingerprint(input: { ip?: string | null; email?: string | null }): string {
  const ip = input.ip?.trim();
  if (ip) return `ip:${ip}`;
  const email = input.email?.trim().toLowerCase();
  return email ? `email:${email}` : "unknown";
}
