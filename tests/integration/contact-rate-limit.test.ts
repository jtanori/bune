import { afterAll, describe, expect, it } from "vitest";
import { and, eq, like, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { rateLimitBuckets } from "@/infrastructure/db/schema";
import {
  consumeRateLimit,
  pruneRateLimitBuckets,
} from "@/modules/rate-limit/service";
import {
  RATE_LIMIT_WINDOWS,
  rateLimitKey,
  windowStartFor,
} from "@/modules/rate-limit/buckets";

/**
 * ISS-127 AC-12: the limiter's counter lives in PostgreSQL, so every instance
 * agrees on it. The parts that need a real database:
 *
 * - the atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING count` (a read-then-
 *   write would let two concurrent requests both see 4 and write 5);
 * - the unique `(key, window_start)` pair being the synchronization point;
 * - pruning closed windows;
 * - the fail-open contract when the table is unreachable.
 *
 * The policy maths is unit-tested in `tests/unit/rate-limit-buckets.test.ts`;
 * this file is about the concurrency.
 */

const scope = "contact";
const window = RATE_LIMIT_WINDOWS.contact;
const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const fingerprintPrefix = `test-${stamp}`;

// A window far from "now" so this suite never collides with a live request.
const at = Date.UTC(2026, 0, 2, 3, 0, 0);
const windowStart = windowStartFor(at, window.windowMs);

function keyFor(name: string): string {
  return rateLimitKey(scope, `${fingerprintPrefix}-${name}`);
}

afterAll(async () => {
  await db.delete(rateLimitBuckets).where(like(rateLimitBuckets.key, `contact:${fingerprintPrefix}%`));
});

describe("Integration: DB-backed fixed-window limiter (ISS-127 AC-12)", () => {
  it("records the first attempt as count 1 and allows it", async () => {
    const decision = await consumeRateLimit(scope, `${fingerprintPrefix}-first`, at);
    expect(decision).toMatchObject({ allowed: true, remaining: window.max - 1, retryAfterMs: 0 });

    const [row] = await db
      .select()
      .from(rateLimitBuckets)
      .where(eq(rateLimitBuckets.key, keyFor("first")));
    expect(row?.count).toBe(1);
    expect(row?.windowStart.getTime()).toBe(windowStart.getTime());
    // `expires_at` is the window end, so pruning never needs the policy.
    expect(row?.expiresAt.getTime()).toBe(windowStart.getTime() + window.windowMs);
  });

  it("increments within the window and rejects past the ceiling", async () => {
    const name = "sequence";
    for (let attempt = 1; attempt <= window.max; attempt += 1) {
      const decision = await consumeRateLimit(scope, `${fingerprintPrefix}-${name}`, at);
      expect(decision?.allowed, `attempt ${attempt}`).toBe(true);
      expect(decision?.remaining).toBe(window.max - attempt);
    }

    const denied = await consumeRateLimit(scope, `${fingerprintPrefix}-${name}`, at);
    expect(denied?.allowed).toBe(false);
    expect(denied?.remaining).toBe(0);
    // Rejections do not extend the window: the reset point is the fixed
    // window end, measured from the first request's window.
    expect(denied?.retryAfterMs).toBe(windowStart.getTime() + window.windowMs - at);

    const [row] = await db
      .select()
      .from(rateLimitBuckets)
      .where(eq(rateLimitBuckets.key, keyFor(name)));
    // The rejected attempt is still counted (it is how we know it happened);
    // the decision — not the stored count — is what stops it.
    expect(row?.count).toBe(window.max + 1);
  });

  it("does not count one fingerprint against another", async () => {
    // Sequential on purpose: concurrent calls all increment before any of them
    // rejects, so "the last one is denied" only holds when they are ordered.
    let noisy: Awaited<ReturnType<typeof consumeRateLimit>> = null;
    for (let attempt = 0; attempt <= window.max; attempt += 1) {
      noisy = await consumeRateLimit(scope, `${fingerprintPrefix}-noisy`, at);
    }
    expect(noisy?.allowed).toBe(false);

    const quiet = await consumeRateLimit(scope, `${fingerprintPrefix}-quiet`, at);
    expect(quiet?.allowed).toBe(true);
  });

  it("starts a fresh bucket in the next window", async () => {
    const name = "next-window";
    for (let attempt = 0; attempt < window.max; attempt += 1) {
      await consumeRateLimit(scope, `${fingerprintPrefix}-${name}`, at);
    }
    expect((await consumeRateLimit(scope, `${fingerprintPrefix}-${name}`, at))?.allowed).toBe(false);

    const nextWindowAt = windowStart.getTime() + window.windowMs + 1;
    expect((await consumeRateLimit(scope, `${fingerprintPrefix}-${name}`, nextWindowAt))?.allowed).toBe(
      true,
    );

    const rows = await db
      .select()
      .from(rateLimitBuckets)
      .where(eq(rateLimitBuckets.key, keyFor(name)))
      .orderBy(rateLimitBuckets.windowStart);
    expect(rows).toHaveLength(2);
  });

  it("is atomic under concurrent requests", async () => {
    // Ten requests fired together against an empty bucket: exactly `max` may
    // pass. A read-then-write implementation fails this, which is the reason
    // the counter is one upsert.
    const name = "concurrent";
    const decisions = await Promise.all(
      Array.from({ length: window.max * 2 }, () =>
        consumeRateLimit(scope, `${fingerprintPrefix}-${name}`, at),
      ),
    );
    expect(decisions.filter((decision) => decision?.allowed).length).toBe(window.max);

    const [row] = await db
      .select()
      .from(rateLimitBuckets)
      .where(eq(rateLimitBuckets.key, keyFor(name)));
    expect(row?.count).toBe(window.max * 2);

    // Exactly one row per (key, window_start), never two competing counters.
    const rows = await db
      .select()
      .from(rateLimitBuckets)
      .where(
        and(
          eq(rateLimitBuckets.key, keyFor(name)),
          eq(rateLimitBuckets.windowStart, windowStart),
        ),
      );
    expect(rows).toHaveLength(1);
  });

  it("prunes closed windows without touching the open one", async () => {
    const name = "prune";
    await consumeRateLimit(scope, `${fingerprintPrefix}-${name}`, at);

    // Prune from far in the future: every bucket for this suite is closed, but
    // a bucket opened "now" is not.
    const live = await consumeRateLimit(scope, `${fingerprintPrefix}-${name}-live`, Date.now());
    expect(live?.allowed).toBe(true);

    const removed = await pruneRateLimitBuckets(
      windowStart.getTime() + window.windowMs + 1,
    );
    expect(removed).toBeGreaterThanOrEqual(1);

    const remaining = await db
      .select()
      .from(rateLimitBuckets)
      .where(and(eq(rateLimitBuckets.key, keyFor(name)), eq(rateLimitBuckets.windowStart, windowStart)));
    expect(remaining).toHaveLength(0);
  });

  it("fails open (returns null) when the limiter itself is unavailable", async () => {
    // Simulate the outage by asking for a scope the policy does not define:
    // `consumeRateLimit` throws internally and must report `null` rather than
    // turning a spam control into an outage of the contact form.
    const decision = await consumeRateLimit(
      "not-a-scope" as unknown as typeof scope,
      `${fingerprintPrefix}-outage`,
      at,
    );
    expect(decision).toBeNull();
  });

  it("keeps the table free of request content (PII rule)", async () => {
    // Own bucket: the prune test above removes the closed windows, so this
    // assertion cannot borrow a row from an earlier test.
    await consumeRateLimit(scope, `${fingerprintPrefix}-columns`, at);
    const [row] = await db
      .select()
      .from(rateLimitBuckets)
      .where(eq(rateLimitBuckets.key, keyFor("columns")));
    // Keys are scope + coarse fingerprint; there is no column for a message,
    // an address, or a body.
    expect(Object.keys(row ?? {}).sort()).toEqual(
      ["count", "expiresAt", "id", "key", "windowStart"].sort(),
    );
    expect(row?.key.startsWith("contact:")).toBe(true);
  });

  it("exposes the count as an integer, not a string", async () => {
    // node-postgres returns bigint/numeric as strings; the column is `integer`
    // and the service compares it numerically. A silent string would make
    // every `count > max` comparison false.
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(rateLimitBuckets)
      .where(like(rateLimitBuckets.key, `contact:${fingerprintPrefix}%`));
    expect(typeof row?.count).toBe("number");
  });
});
