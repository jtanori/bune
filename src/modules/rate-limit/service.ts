import "server-only";
import { lt, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { rateLimitBuckets } from "@/infrastructure/db/schema";
import {
  RATE_LIMIT_WINDOWS,
  decideRateLimit,
  rateLimitKey,
  windowStartFor,
  type RateLimitDecision,
  type RateLimitScope,
} from "./buckets";

/**
 * DB-backed fixed-window limiter (ISS-127 AC-12).
 *
 * The counter is one atomic upsert:
 *
 * ```sql
 * INSERT INTO rate_limit_buckets (key, window_start, count, expires_at)
 * VALUES (…, 1, …)
 * ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limit_buckets.count + 1
 * RETURNING count
 * ```
 *
 * PostgreSQL evaluates the conflict under the row lock it takes for the update,
 * so two instances racing on the same window cannot both observe the previous
 * value. The decision is then a pure function of the returned count, which keeps
 * the policy (`max`, window size) unit-testable without a database.
 *
 * Failure policy: if the limiter itself is unavailable, callers get `null` and
 * decide. Public submissions treat `null` as *allowed* because an outage of a
 * spam control must not take the contact form down; the persisted row and the
 * inbox remain the real boundary.
 */
export async function consumeRateLimit(
  scope: RateLimitScope,
  fingerprint: string,
  now: number = Date.now(),
): Promise<RateLimitDecision | null> {
  try {
    // Everything below — including policy lookup and key derivation — sits
    // inside the try. An unknown scope is a programming error, but a limiter is
    // a spam control: it reports `null` and lets the caller decide rather than
    // throwing into a public form.
    const window = RATE_LIMIT_WINDOWS[scope];
    const windowStart = windowStartFor(now, window.windowMs);
    const expiresAt = new Date(windowStart.getTime() + window.windowMs);
    const key = rateLimitKey(scope, fingerprint);

    const [row] = await db
      .insert(rateLimitBuckets)
      .values({ key, windowStart, count: 1, expiresAt })
      .onConflictDoUpdate({
        target: [rateLimitBuckets.key, rateLimitBuckets.windowStart],
        // The unique pair is the concurrency control: the update sees the
        // committed count and adds exactly one.
        set: { count: sql`${rateLimitBuckets.count} + 1` },
      })
      .returning({ count: rateLimitBuckets.count });

    const count = row?.count;
    if (typeof count !== "number") return null;
    return decideRateLimit(count, window, windowStart, now);
  } catch {
    // No logging: the key is a fingerprint and the failure is already visible
    // through the request outcome. Callers choose fail-open or fail-closed.
    return null;
  }
}

/**
 * Prunes buckets whose window has closed. Safe to call from a job; returns the
 * number of rows removed so the caller can report it without touching values.
 */
export async function pruneRateLimitBuckets(now: number = Date.now()): Promise<number> {
  // `lt` with a Date goes through the column's timestamp mapping; the same
  // comparison written as raw SQL passes the Date straight to postgres.js,
  // which rejects it.
  const result = await db
    .delete(rateLimitBuckets)
    .where(lt(rateLimitBuckets.expiresAt, new Date(now)))
    .returning({ id: rateLimitBuckets.id });
  return result.length;
}
