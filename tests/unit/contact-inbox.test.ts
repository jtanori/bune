import { beforeEach, describe, expect, it } from "vitest";
import {
  CONTACT_RATE_LIMIT_MAX_ATTEMPTS,
  CONTACT_RATE_LIMIT_WINDOW_MS,
  contactFingerprint,
} from "../../src/modules/contact/rate-limit";
import {
  decideRateLimit,
  rateLimitKey,
  windowStartFor,
} from "../../src/modules/rate-limit/buckets";
import {
  CONTACT_STATUS_TRANSITIONS,
  canTransitionContactStatus,
  contactNotificationPayload,
  type ContactMessageInput,
} from "../../src/modules/contact/service";

/**
 * ISS-167 unit slice: the parts that must be provable without a database —
 * the honeypot/rate-limit policy, the From/Reply-To contract (F-S02), and the
 * inbox state machine.
 */

const input: ContactMessageInput = {
  name: "Ada Lovelace",
  email: "ada@buyer.test",
  subject: "Delayed order",
  orderNumber: "ORD-123",
  message: "Where is my order?\nThanks.",
};

describe("ISS-167/ISS-127: contact rate-limit policy", () => {
  // ISS-127 AC-12 moved the counter out of a per-instance Map into
  // `rate_limit_buckets`, shared with the newsletter. The policy (window,
  // ceiling, per-fingerprint keys, no window extension on rejection) is pure
  // and still proven here; the DB increment itself is covered by the
  // integration suite (`contact-rate-limit.test.ts`).
  const window = {
    windowMs: CONTACT_RATE_LIMIT_WINDOW_MS,
    max: CONTACT_RATE_LIMIT_MAX_ATTEMPTS,
  };

  it("uses one shared window for both public forms", async () => {
    const { RATE_LIMIT_WINDOWS } = await import("../../src/modules/rate-limit/buckets");
    expect(RATE_LIMIT_WINDOWS.contact).toEqual(window);
    // The newsletter and the contact form deliberately share the ceiling, so an
    // operator reading the docs sees one number, not two that can drift.
    expect(RATE_LIMIT_WINDOWS.newsletter).toEqual(window);
  });

  it("allows exactly the configured number of attempts per window", () => {
    // Aligned to the window so the reset point is exactly one window away.
    const start = CONTACT_RATE_LIMIT_WINDOW_MS * 2;
    const windowStart = windowStartFor(start, window.windowMs);
    expect(windowStart.getTime()).toBe(start);

    for (let count = 1; count <= CONTACT_RATE_LIMIT_MAX_ATTEMPTS; count += 1) {
      const decision = decideRateLimit(count, window, windowStart, start);
      expect(decision.allowed, `attempt ${count}`).toBe(true);
      expect(decision.remaining).toBe(CONTACT_RATE_LIMIT_MAX_ATTEMPTS - count);
    }

    const blocked = decideRateLimit(
      CONTACT_RATE_LIMIT_MAX_ATTEMPTS + 1,
      window,
      windowStart,
      start,
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterMs).toBe(CONTACT_RATE_LIMIT_WINDOW_MS);
  });

  it("reports the remaining time from the fixed window start, not the last attempt", () => {
    // A window-aligned start, so the expected retry hint is exact rather than
    // `windowMs - (start % windowMs)`.
    const start = CONTACT_RATE_LIMIT_WINDOW_MS;
    const windowStart = windowStartFor(start, window.windowMs);
    expect(windowStart.getTime()).toBe(start);

    // Hammering mid-window must not move the reset point: the retry hint is
    // measured from the window start that opened on the first request.
    const blocked = decideRateLimit(
      CONTACT_RATE_LIMIT_MAX_ATTEMPTS + 1,
      window,
      windowStart,
      start + 60_000,
    );
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBe(CONTACT_RATE_LIMIT_WINDOW_MS - 60_000);

    // Once the window expires the next bucket starts empty.
    const nextStart = windowStartFor(start + CONTACT_RATE_LIMIT_WINDOW_MS, window.windowMs);
    const afterWindow = decideRateLimit(1, window, nextStart, start + CONTACT_RATE_LIMIT_WINDOW_MS);
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(CONTACT_RATE_LIMIT_MAX_ATTEMPTS - 1);
  });

  it("keys are per fingerprint, so one flood does not block everyone", () => {
    // The bucket key is derived (and hashed) by the shared limiter, not here.
    const noisy = rateLimitKey("contact", contactFingerprint({ ip: "203.0.113.99" }));
    const quiet = rateLimitKey("contact", contactFingerprint({ ip: "203.0.113.100" }));
    expect(noisy).not.toBe(quiet);
    // Same client, different spacing: one bucket.
    expect(rateLimitKey("contact", contactFingerprint({ ip: " 203.0.113.99 " }))).toBe(noisy);
  });

  it("prefers the transport address over the submitted email", () => {
    expect(contactFingerprint({ ip: "203.0.113.7", email: "a@b.test" })).toBe("ip:203.0.113.7");
    expect(contactFingerprint({ ip: null, email: "A@B.test " })).toBe("email:a@b.test");
    expect(contactFingerprint({})).toBe("unknown");
  });
});

describe("ISS-167: contact notification headers (F-S02)", () => {
  it("sends From: the store and Reply-To: the visitor — never the reverse", () => {
    const payload = contactNotificationPayload(input);

    // The visitor's address must appear ONLY in Reply-To.
    expect(payload.replyTo).toBe("ada@buyer.test");
    expect(payload.from).not.toContain("ada@buyer.test");

    const fromAddress = /<([^>]+)>/.exec(payload.from)?.[1];
    expect(fromAddress).toBeTruthy();
    expect(fromAddress).not.toBe(input.email);
  });

  it("routes notifications to CONTACT_EMAIL when the deployment configures it", () => {
    const previous = process.env.CONTACT_EMAIL;
    process.env.CONTACT_EMAIL = "inbox@shop.test";
    try {
      const payload = contactNotificationPayload(input);
      expect(payload.to).toBe("inbox@shop.test");
      expect(payload.from).toContain("inbox@shop.test");
    } finally {
      if (previous === undefined) delete process.env.CONTACT_EMAIL;
      else process.env.CONTACT_EMAIL = previous;
    }
  });

  it("carries the order number and escapes HTML in the body", () => {
    const payload = contactNotificationPayload({ ...input, message: "<script>alert(1)</script>" });
    expect(payload.subject).toBe("[Contact] Delayed order (ORD-123)");
    expect(payload.html).not.toContain("<script>");
    expect(payload.html).toContain("&lt;script&gt;");
    expect(payload.text).toContain("<script>alert(1)</script>");
    expect(contactNotificationPayload(input).text).toContain("Where is my order?");
  });
});

describe("ISS-167: contact inbox state machine", () => {
  it("never allows an arbitrary jump into or out of spam", () => {
    expect(canTransitionContactStatus("open", "read")).toBe(true);
    expect(canTransitionContactStatus("open", "replied")).toBe(true);
    expect(canTransitionContactStatus("open", "spam")).toBe(true);
    expect(canTransitionContactStatus("read", "open")).toBe(false);
    expect(canTransitionContactStatus("spam", "replied")).toBe(false);
    // A false-positive spam mark is recoverable, but only back to open.
    expect(canTransitionContactStatus("spam", "open")).toBe(true);
  });

  it("treats a same-status update as a no-op rather than an error", () => {
    for (const status of Object.keys(CONTACT_STATUS_TRANSITIONS) as Array<
      keyof typeof CONTACT_STATUS_TRANSITIONS
    >) {
      expect(canTransitionContactStatus(status, status)).toBe(true);
    }
  });

  it("declares every status as a transition target somewhere", () => {
    const targets = new Set(Object.values(CONTACT_STATUS_TRANSITIONS).flatMap((next) => [...next]));
    for (const status of Object.keys(CONTACT_STATUS_TRANSITIONS)) {
      expect(targets.has(status as never), `${status} unreachable`).toBe(true);
    }
  });
});
