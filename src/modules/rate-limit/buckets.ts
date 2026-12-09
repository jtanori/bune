/**
 * Shared fixed-window rate limiter (ISS-127 AC-12).
 *
 * ## Why this exists next to a working in-process limiter
 *
 * `modules/contact/rate-limit.ts` counts in a `Map`, which is fine for one
 * process and wrong for the deployment: Vercel runs several instances, so a
 * client gets one full budget per instance. A table is the smallest thing that
 * makes every instance agree.
 *
 * ## Shape
 *
 * One row per `(key, window_start)`; `count` is incremented with a single
 * `INSERT … ON CONFLICT DO UPDATE`, so two concurrent requests cannot both read
 * "4" and write "5". `expires_at` is `window_start + window`, written so a
 * maintenance job (or the next request for that key) can prune whole windows
 * without scanning history.
 *
 * ## What this module is not
 *
 * It is not an anti-abuse guarantee. It bounds how much damage one fingerprint
 * can do per window; the honeypot and the persisted row do the rest. Keys are
 * coarse fingerprints, never message content, and they are never logged.
 */

import { createHash } from "node:crypto";

export const RATE_LIMIT_WINDOWS = {
  /** Public contact submissions. */
  contact: { windowMs: 10 * 60 * 1000, max: 5 },
  /** Newsletter subscribe attempts, by IP and by normalized email. */
  newsletter: { windowMs: 10 * 60 * 1000, max: 5 },
  /** Data-subject requests from an authenticated account. */
  privacy_request: { windowMs: 60 * 60 * 1000, max: 5 },
  /** Account-deletion requests/cancellations from an authenticated account. */
  account_deletion: { windowMs: 60 * 60 * 1000, max: 5 },
  /** Verification email sends for the current address. */
  email_verification: { windowMs: 60 * 60 * 1000, max: 3 },
  /** Verification emails for a requested new address. */
  email_change: { windowMs: 60 * 60 * 1000, max: 3 },
} as const;

export type RateLimitScope = keyof typeof RATE_LIMIT_WINDOWS;

export interface RateLimitDecision {
  allowed: boolean;
  /** Milliseconds until the current window resets (0 when allowed). */
  retryAfterMs: number;
  /** Attempts left in this window after the current one. */
  remaining: number;
  /** Which window this decision belongs to. */
  windowStart: Date;
}

export interface RateLimitWindow {
  windowMs: number;
  max: number;
}

/**
 * Aligns `now` to the start of its fixed window.
 *
 * Fixed rather than sliding on purpose: the window boundary is a property of
 * the clock, so two instances compute the same `window_start` without
 * coordinating, which is what makes the unique constraint the synchronization
 * point.
 */
export function windowStartFor(now: number, windowMs: number): Date {
  if (!Number.isFinite(now) || now <= 0) throw new Error("rate limit requires a real timestamp");
  if (!Number.isFinite(windowMs) || windowMs <= 0)
    throw new Error("rate limit window must be positive");
  return new Date(Math.floor(now / windowMs) * windowMs);
}

/**
 * The decision for a count. Rejections never extend the window: the first
 * request opened it and it resets on schedule. `count` is the value *after*
 * this attempt has been recorded.
 */
export function decideRateLimit(
  count: number,
  window: RateLimitWindow,
  windowStart: Date,
  now: number,
): RateLimitDecision {
  const windowEnd = windowStart.getTime() + window.windowMs;
  const retryAfterMs = Math.max(0, windowEnd - now);
  if (count > window.max) {
    return { allowed: false, retryAfterMs, remaining: 0, windowStart };
  }
  return {
    allowed: true,
    retryAfterMs: 0,
    remaining: Math.max(0, window.max - count),
    windowStart,
  };
}

/**
 * Builds the stored key. Never pass an email body or a session token here.
 *
 * ## Why the fingerprint is hashed
 *
 * The fingerprint is a client IP (`ip:203.0.113.9`) or, when a route cannot see
 * headers, the submitted address (`email:buyer@example.test`). The key is then
 * **persisted** in `rate_limit_buckets` for the length of the window, which
 * makes the raw value personal data at rest — and it is precisely the kind an
 * operator would later `SELECT` while debugging, putting customer addresses in
 * a terminal scrollback.
 *
 * A key does not need to be reversible to count. A truncated SHA-256 keeps the
 * two requirements a key actually has — the same fingerprint always maps to the
 * same key, different fingerprints almost never collide — and drops the one it
 * does not: being readable. `ip:`/`email:` is kept as a prefix so a bucket can
 * still be classified without identifying anyone.
 *
 * Unsalted on purpose? No: a bare hash of an email is trivially reversible by
 * trying the address you suspect. The salt is the scope, which is stable across
 * instances but not a secret — this is defence in depth, not encryption. The
 * real guarantee is that the plaintext never reaches the table.
 */
export function rateLimitKey(scope: RateLimitScope, fingerprint: string): string {
  const normalized = (fingerprint || "unknown").trim().toLowerCase().slice(0, 200);
  const digest = createHash("sha256").update(`${scope}:${normalized}`).digest("hex");
  const kind = normalized.split(":")[0] === "email" ? "email" : "ip";
  return `${scope}:${kind}:${digest.slice(0, 40)}`;
}
