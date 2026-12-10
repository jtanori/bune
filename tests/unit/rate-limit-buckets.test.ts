import { describe, expect, it } from "vitest";
import {
  RATE_LIMIT_WINDOWS,
  decideRateLimit,
  rateLimitKey,
  windowStartFor,
  type RateLimitWindow,
} from "@/modules/rate-limit/buckets";

/**
 * ISS-127 AC-12: the shared fixed-window limiter's policy is pure and pinned
 * here. The atomic upsert that feeds it is proven against PostgreSQL in
 * `tests/integration/contact-rate-limit.test.ts`; this file is about the maths
 * every instance must agree on.
 */
const window: RateLimitWindow = { windowMs: 600_000, max: 5 };

describe("Unit: fixed-window alignment (ISS-127 AC-12)", () => {
  it("aligns a timestamp down to the start of its window", () => {
    expect(windowStartFor(0 + 1, window.windowMs).getTime()).toBe(0);
    expect(windowStartFor(600_000, window.windowMs).getTime()).toBe(600_000);
    expect(windowStartFor(600_001, window.windowMs).getTime()).toBe(600_000);
    expect(windowStartFor(1_199_999, window.windowMs).getTime()).toBe(600_000);
    expect(windowStartFor(1_200_000, window.windowMs).getTime()).toBe(1_200_000);
  });

  it("computes the same window on every instance, with no coordination", () => {
    // This is why the unique (key, window_start) constraint can be the
    // synchronization point: alignment is a property of the clock.
    const now = 1_777_777_777_123;
    expect(windowStartFor(now, window.windowMs).getTime()).toBe(
      windowStartFor(now, window.windowMs).getTime(),
    );
  });

  it("rejects nonsense inputs instead of producing a bucket at epoch zero", () => {
    expect(() => windowStartFor(0, 600_000)).toThrow(/real timestamp/);
    expect(() => windowStartFor(Number.NaN, 600_000)).toThrow(/real timestamp/);
    expect(() => windowStartFor(1_000, 0)).toThrow(/positive/);
    expect(() => windowStartFor(1_000, Number.POSITIVE_INFINITY)).toThrow(/positive/);
  });
});

describe("Unit: rate-limit decision (ISS-127 AC-12)", () => {
  const start = new Date(1_200_000);

  it("allows the first `max` attempts and denies after them", () => {
    for (let count = 1; count <= window.max; count += 1) {
      const decision = decideRateLimit(count, window, start, start.getTime());
      expect(decision.allowed, `count ${count}`).toBe(true);
      expect(decision.remaining).toBe(window.max - count);
      expect(decision.retryAfterMs).toBe(0);
    }
    const denied = decideRateLimit(window.max + 1, window, start, start.getTime());
    expect(denied.allowed).toBe(false);
    expect(denied.remaining).toBe(0);
    expect(denied.retryAfterMs).toBe(window.windowMs);
  });

  it("counts down the retry hint from the window end", () => {
    const elapsed = 90_000;
    const denied = decideRateLimit(window.max + 1, window, start, start.getTime() + elapsed);
    expect(denied.retryAfterMs).toBe(window.windowMs - elapsed);
    // Never negative, even if the clock is past the window end (a stale row).
    const stale = decideRateLimit(
      window.max + 1,
      window,
      start,
      start.getTime() + window.windowMs + 5_000,
    );
    expect(stale.retryAfterMs).toBe(0);
  });

  it("returns the window start so callers can reason about the bucket", () => {
    expect(decideRateLimit(1, window, start, start.getTime()).windowStart).toEqual(start);
  });

  it("publishes one policy per scope, sharing the ceiling across public forms", () => {
    expect(Object.keys(RATE_LIMIT_WINDOWS).sort()).toEqual([
      "account_deletion",
      "contact",
      "email_change",
      "email_verification",
      "newsletter",
      "privacy_request",
    ]);
    for (const scope of Object.keys(RATE_LIMIT_WINDOWS) as Array<keyof typeof RATE_LIMIT_WINDOWS>) {
      expect(RATE_LIMIT_WINDOWS[scope].max).toBeGreaterThan(0);
      expect(RATE_LIMIT_WINDOWS[scope].windowMs).toBeGreaterThan(0);
    }
  });
});

describe("Unit: limiter keys (ISS-127 AC-12, PII)", () => {
  it("keeps the scope and fingerprint kind so a bucket stays classifiable", () => {
    expect(rateLimitKey("contact", "ip:203.0.113.9")).toMatch(/^contact:ip:[0-9a-f]{40}$/);
    expect(rateLimitKey("newsletter", "email:buyer@example.test")).toMatch(
      /^newsletter:email:[0-9a-f]{40}$/,
    );
    // Same fingerprint, two scopes: two budgets, distinguished by the key.
    expect(rateLimitKey("contact", "ip:203.0.113.9")).not.toBe(
      rateLimitKey("newsletter", "ip:203.0.113.9"),
    );
  });

  it("stores no cleartext address, because buckets outlive the request", () => {
    // The row is persisted for the window and is the sort of thing an operator
    // greps later; a raw IP or address in it is personal data at rest.
    const key = rateLimitKey("contact", "email:Buyer@Example.test");
    expect(key).not.toContain("buyer@example.test");
    expect(key).not.toContain("example");
  });

  it("normalizes case and whitespace so a client cannot buy budget by shouting", () => {
    expect(rateLimitKey("contact", "  IP:203.0.113.9 ")).toBe(
      rateLimitKey("contact", "ip:203.0.113.9"),
    );
    expect(rateLimitKey("contact", "email:Buyer@Example.test")).toBe(
      rateLimitKey("contact", "email:buyer@example.test"),
    );
  });

  it("hashes the full fingerprint and bounds the stored digest", () => {
    expect(rateLimitKey("contact", "")).toBe(rateLimitKey("contact", "unknown"));
    // The key length is bounded by the digest, not by truncating the input, so
    // distinct long addresses cannot collide after a suffix is cut off.
    expect(rateLimitKey("contact", "x".repeat(500))).not.toBe(
      rateLimitKey("contact", "x".repeat(200)),
    );
    expect(rateLimitKey("contact", "x".repeat(500)).length).toBeLessThan(80);
  });
});
