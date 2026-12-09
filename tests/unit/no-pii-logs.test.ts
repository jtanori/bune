/**
 * Unit: the newsletter and contact consent flows log no PII (ISS-127 AC-14).
 *
 * ## Why this exists separately from `email-provider.test.ts`
 *
 * That suite proves the *transports* never log a message. This one covers the
 * layer above: the services that decide what to do with an address, a consent
 * version, and a rate-limit key. Those are the places an address is most likely
 * to leak into a log line, because they are the places that hold it while
 * deciding something.
 *
 * The rule the issue states is narrow and worth restating exactly:
 *
 *   - A **recipient address** and a **message body** are PII and are never
 *     logged at `info`.
 *   - A **coarse fingerprint** (`ip:…`, `email:…` after hashing) is not PII and
 *     is allowed — that is how a rate-limit denial becomes debuggable at all.
 *
 * ## Why it asserts "nothing at all" rather than "no PII"
 *
 * Asserting that no log line *contains* the address would pass a
 * `console.log(subject)` that leaks the body instead. These services currently
 * log nothing, and that is the invariant worth pinning: any future log line
 * here is a deliberate change that has to update this test.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const spies: Array<ReturnType<typeof vi.spyOn>> = [];

beforeEach(() => {
  spies.length = 0;
  for (const method of ["log", "info", "warn", "error", "debug"] as const) {
    spies.push(vi.spyOn(console, method).mockImplementation(() => {}));
  }
});

afterEach(() => {
  spies.forEach((spy) => spy.mockRestore());
  vi.unstubAllGlobals();
  vi.doUnmock("@/db");
});

/** Flattens every console call into one searchable string. */
function loggedText(): string {
  return spies
    .flatMap((spy) => spy.mock.calls as unknown[][])
    .map((args) => args.map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg))).join(" "))
    .join("\n");
}

describe("Unit: consent flows log no PII (ISS-127 AC-14)", () => {
  it("does not log the address, consent version, or body while subscribing", async () => {
    // The database is not up in the unit suite, so the service is expected to
    // fail. The point is that it fails *quietly*: an error path is exactly when
    // someone is tempted to add `console.error(email)`.
    vi.doMock("@/db", () => ({
      db: {
        select: () => {
          throw new Error("no database in unit suite");
        },
        insert: () => {
          throw new Error("no database in unit suite");
        },
        update: () => {
          throw new Error("no database in unit suite");
        },
      },
    }));

    const { subscribeToNewsletter } = await import("@/modules/marketing/newsletter-service");
    await subscribeToNewsletter({
      email: "pii-canary@example.test",
      consentVersion: "base/privacy/en@3",
      source: "unit",
      enforceRateLimit: false,
    }).catch(() => undefined);

    expect(loggedText()).not.toContain("pii-canary@example.test");
    expect(loggedText()).toBe("");
  });

  it("does not log the visitor's address or message while submitting contact", async () => {
    vi.doMock("@/db", () => ({
      db: {
        select: () => {
          throw new Error("no database in unit suite");
        },
        insert: () => {
          throw new Error("no database in unit suite");
        },
        update: () => {
          throw new Error("no database in unit suite");
        },
      },
    }));

    const { submitContactMessage } = await import("@/modules/contact/service");
    await submitContactMessage({
      name: "PII Canary",
      email: "pii-canary@example.test",
      subject: "Hello",
      message: "A body that must never reach a log line.",
      consent: true,
      locale: "en",
      enforceRateLimit: false,
    }).catch(() => undefined);

    expect(loggedText()).not.toContain("pii-canary@example.test");
    expect(loggedText()).not.toContain("must never reach a log line");
    expect(loggedText()).toBe("");
  });

  it("never stores a cleartext address in the rate-limit key", async () => {
    const { rateLimitKey } = await import("@/modules/rate-limit/buckets");
    const { contactFingerprint } = await import("@/modules/contact/rate-limit");

    // Server actions cannot read request headers, so the contact fingerprint
    // falls back to the address itself. That value is then *persisted* as part
    // of the bucket key, which is why the key has to be a digest.
    const fingerprint = contactFingerprint({ email: "pii-canary@example.test" });
    expect(fingerprint).toBe("email:pii-canary@example.test");

    const key = rateLimitKey("contact", fingerprint);
    expect(key).not.toContain("pii-canary@example.test");
    expect(key).toMatch(/^contact:email:[0-9a-f]{40}$/);

    // The IP path is the same story: a client address is personal data.
    expect(rateLimitKey("contact", contactFingerprint({ ip: "203.0.113.9" }))).not.toContain(
      "203.0.113.9",
    );

    expect(loggedText()).toBe("");
  });
});
