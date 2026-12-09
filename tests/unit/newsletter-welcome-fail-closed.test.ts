/**
 * Unit: the welcome email refuses to send when it cannot sign a working link
 * (ISS-127 Phase B step 5, AC-11).
 *
 * ## The rule this pins
 *
 * A welcome email's only opt-out is the link inside it. `UNSUBSCRIBE_SECRET` is
 * what makes that link verifiable. If a production deployment is missing the
 * secret, the two possible behaviours are:
 *
 *   1. Fall back to the development secret. Every link then verifies against a
 *      value printed in this repository — a customer could forge anyone's
 *      unsubscribe URL, and rotating the secret would silently invalidate
 *      already-delivered links. This is the failure the issue calls out.
 *   2. Don't send. The subscriber is stored and consent is recorded; the
 *      greeting is skipped and reported as `no_secret`.
 *
 * The issue requires (2), so the assertion is that `emailService.send` is never
 * called — not that it throws, and not that it sends something degraded.
 *
 * ## Why `NODE_ENV` is set explicitly
 *
 * `unsubscribeSecret({ requireInProduction: true })` only fails closed under
 * `NODE_ENV=production`; everywhere else it deliberately uses a fake dev secret
 * so local signup works out of the box. The test therefore states the
 * deployment it is describing instead of relying on the ambient value, which
 * under `isolate: false` is whatever an earlier file left behind.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendMock = vi.fn();

/**
 * `NODE_ENV` is declared readonly in `@types/node`, and rightly so for
 * application code. A test that describes a production deployment has to set
 * it; going through one named helper keeps that in a single place instead of
 * four `@ts-expect-error`s.
 */
function setNodeEnv(value: string): void {
  (process.env as Record<string, string | undefined>).NODE_ENV = value;
}

/**
 * The email service is replaced at the module boundary — the point of the test
 * is the *decision* not to send, so the transport must not run at all. This
 * mock is installed with `doMock` inside the test rather than `vi.mock` at the
 * top level because integration files share the process; `doMock` with
 * `vi.resetModules()` applies it to a fresh import.
 */
describe("Unit: welcome email without UNSUBSCRIBE_SECRET (ISS-127 AC-11)", () => {
  const env = { ...process.env };

  beforeEach(() => {
    sendMock.mockReset();
    sendMock.mockResolvedValue({ id: "mail", provider: "resend", success: true });
    vi.resetModules();
    vi.doMock("@/modules/email/service", () => ({
      emailService: { send: sendMock },
      EmailService: class {
        send = sendMock;
      },
    }));
  });

  afterEach(() => {
    process.env = { ...env };
    vi.doUnmock("@/modules/email/service");
    vi.resetModules();
  });

  it("sends nothing in production and reports no_secret", async () => {
    setNodeEnv("production");
    delete process.env.UNSUBSCRIBE_SECRET;

    const { sendNewsletterWelcomeEmail } = await import("@/modules/marketing/newsletter-welcome");
    const outcome = await sendNewsletterWelcomeEmail({
      email: "subscriber@example.test",
      locale: "en",
      consentVersion: "base/privacy/en@3",
    });

    expect(outcome).toBe("no_secret");
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("also refuses when the secret is present but blank", async () => {
    // An empty secret is the shape a misconfigured deploy actually produces:
    // the variable is defined, so a naive `in`/falsy-object check passes, but
    // there is nothing to sign with.
    setNodeEnv("production");
    process.env.UNSUBSCRIBE_SECRET = "   ";

    const { sendNewsletterWelcomeEmail } = await import("@/modules/marketing/newsletter-welcome");
    expect(
      await sendNewsletterWelcomeEmail({
        email: "subscriber@example.test",
        locale: "en",
        consentVersion: "v1",
      }),
    ).toBe("no_secret");
    expect(sendMock).not.toHaveBeenCalled();
  });

  it("sends once a secret exists, with the link in the body", async () => {
    // The negative assertion above is only meaningful if the same code path
    // sends when configured — otherwise "no_secret" could be the answer to
    // everything.
    setNodeEnv("production");
    process.env.UNSUBSCRIBE_SECRET = "a-real-production-secret-of-decent-length";

    const { sendNewsletterWelcomeEmail } = await import("@/modules/marketing/newsletter-welcome");
    expect(
      await sendNewsletterWelcomeEmail({
        email: "subscriber@example.test",
        locale: "en",
        consentVersion: "v1",
      }),
    ).toBe("sent");

    expect(sendMock).toHaveBeenCalledTimes(1);
    const [message] = sendMock.mock.calls[0] as Array<Record<string, string>>;
    expect(message!.to).toBe("subscriber@example.test");
    expect(message!.html).toContain("/en/unsubscribe?token=");

    // The issue is explicit that the contract is a visible link, not headers.
    expect(JSON.stringify(message)).not.toMatch(/list-unsubscribe/i);
  });

  it("reports a transport failure as failed without throwing into the caller", async () => {
    // A signup is already committed when this runs; an email outage must not
    // turn a successful subscription into a 500.
    setNodeEnv("production");
    process.env.UNSUBSCRIBE_SECRET = "a-real-production-secret-of-decent-length";
    sendMock.mockRejectedValue(new Error("resend is down"));

    const { sendNewsletterWelcomeEmail } = await import("@/modules/marketing/newsletter-welcome");
    expect(
      await sendNewsletterWelcomeEmail({
        email: "subscriber@example.test",
        locale: "en",
        consentVersion: "v1",
      }),
    ).toBe("failed");
  });
});
