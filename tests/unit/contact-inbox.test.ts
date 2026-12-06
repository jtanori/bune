import { beforeEach, describe, expect, it } from "vitest";
import {
  CONTACT_RATE_LIMIT_MAX_ATTEMPTS,
  CONTACT_RATE_LIMIT_WINDOW_MS,
  checkContactRateLimit,
  contactFingerprint,
  contactRateLimitKey,
  resetContactRateLimit,
} from "../../src/modules/contact/rate-limit";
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

describe("ISS-167: contact rate limit (fixed window)", () => {
  beforeEach(() => resetContactRateLimit());

  it("allows exactly the configured number of attempts per window", () => {
    const key = contactRateLimitKey("ip:203.0.113.7");
    const start = 1_000_000;

    for (let attempt = 1; attempt <= CONTACT_RATE_LIMIT_MAX_ATTEMPTS; attempt += 1) {
      const result = checkContactRateLimit(key, start);
      expect(result.allowed, `attempt ${attempt}`).toBe(true);
      expect(result.remaining).toBe(CONTACT_RATE_LIMIT_MAX_ATTEMPTS - attempt);
    }

    const blocked = checkContactRateLimit(key, start);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterMs).toBe(CONTACT_RATE_LIMIT_WINDOW_MS);
  });

  it("does not extend the window on rejected attempts", () => {
    const key = "ip:198.51.100.4";
    const start = 5_000;
    for (let index = 0; index < CONTACT_RATE_LIMIT_MAX_ATTEMPTS; index += 1) {
      checkContactRateLimit(key, start);
    }

    // Hammering mid-window must not move the reset point.
    const blockedAgain = checkContactRateLimit(key, start + 60_000);
    expect(blockedAgain.allowed).toBe(false);
    expect(blockedAgain.retryAfterMs).toBe(CONTACT_RATE_LIMIT_WINDOW_MS - 60_000);

    // Once the window expires the key is allowed again from scratch.
    const afterWindow = checkContactRateLimit(key, start + CONTACT_RATE_LIMIT_WINDOW_MS);
    expect(afterWindow.allowed).toBe(true);
    expect(afterWindow.remaining).toBe(CONTACT_RATE_LIMIT_MAX_ATTEMPTS - 1);
  });

  it("keys are per fingerprint, so one flood does not block everyone", () => {
    const noisy = "ip:203.0.113.99";
    for (let index = 0; index < CONTACT_RATE_LIMIT_MAX_ATTEMPTS; index += 1) {
      checkContactRateLimit(noisy, 1_000);
    }
    expect(checkContactRateLimit(noisy, 1_000).allowed).toBe(false);
    expect(checkContactRateLimit("ip:203.0.113.100", 1_000).allowed).toBe(true);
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
