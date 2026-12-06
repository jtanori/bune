/**
 * Fixed-window rate limiter for public contact submissions (ISS-167).
 *
 * Deliberately the same shape as `modules/identity/owner-claim-rate-limit.ts`:
 * an in-process `Map` of counters. Vercel may run several instances, so this is
 * defence in depth, not the only control — the honeypot and the persisted row
 * (plus `/admin/contact` status transitions) are what actually stop abuse from
 * reaching a human. The limiter exists so one client cannot fill the table.
 *
 * `now` is injectable so the window is unit-testable without fake timers and
 * without a database.
 */
export const CONTACT_RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
export const CONTACT_RATE_LIMIT_MAX_ATTEMPTS = 5;

export interface ContactRateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
  remaining: number;
}

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/** Garbage-collect expired buckets so a long-lived instance cannot grow forever. */
function prune(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

/**
 * Builds the limiter key. The first component is a coarse client fingerprint;
 * it is never stored on the message row (PII rule) — it only lives in memory.
 */
export function contactRateLimitKey(fingerprint: string): string {
  return (fingerprint || "unknown").trim().toLowerCase();
}

/**
 * Coarse fingerprint for a submission: the hashed-ish client address when the
 * transport can see it, otherwise the submitted email. Route handlers pass the
 * forwarded address; server actions pass the email because they cannot read
 * the request headers reliably.
 */
export function contactFingerprint(input: { ip?: string | null; email?: string | null }): string {
  const ip = input.ip?.trim();
  if (ip) return `ip:${ip}`;
  const email = input.email?.trim().toLowerCase();
  return email ? `email:${email}` : "unknown";
}

/**
 * Checks and records one attempt atomically. A rejected attempt does not
 * extend the window: the first request opens it, and it resets on schedule.
 */
export function checkContactRateLimit(
  key: string,
  now: number = Date.now(),
): ContactRateLimitResult {
  prune(now);
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + CONTACT_RATE_LIMIT_WINDOW_MS });
    return {
      allowed: true,
      retryAfterMs: 0,
      remaining: CONTACT_RATE_LIMIT_MAX_ATTEMPTS - 1,
    };
  }

  if (bucket.count >= CONTACT_RATE_LIMIT_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterMs: bucket.resetAt - now,
      remaining: 0,
    };
  }

  bucket.count += 1;
  return {
    allowed: true,
    retryAfterMs: 0,
    remaining: CONTACT_RATE_LIMIT_MAX_ATTEMPTS - bucket.count,
  };
}

/** Test/maintenance hook: clear one key, or everything when omitted. */
export function resetContactRateLimit(key?: string): void {
  if (key) {
    buckets.delete(key);
  } else {
    buckets.clear();
  }
}
