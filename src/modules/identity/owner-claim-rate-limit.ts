/**
 * Best-effort, per-instance rate limiter for the one-time owner claim route
 * (ISS-124). Vercel may run several instances, so this is defense in depth:
 * the zero-owner invariant, the 32+ byte token, and the optional email match
 * are the primary controls.
 */
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

export function ownerClaimRateLimitKey(userId: string, ip: string): string {
  return `${userId}:${ip || "unknown"}`;
}

export function checkOwnerClaimRateLimit(key: string, now: number = Date.now()): RateLimitResult {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    return { allowed: true, retryAfterMs: 0 };
  }
  if (bucket.count < MAX_ATTEMPTS) {
    return { allowed: true, retryAfterMs: 0 };
  }
  return { allowed: false, retryAfterMs: bucket.resetAt - now };
}

export function recordOwnerClaimFailure(key: string, now: number = Date.now()): void {
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }
  bucket.count += 1;
}

export function resetOwnerClaimRateLimit(key?: string): void {
  if (key) {
    buckets.delete(key);
  } else {
    buckets.clear();
  }
}
