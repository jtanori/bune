import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deliver,
  mailpitOverrideEnabled,
  resolveEmailTransport,
  type TransportEnv,
} from "@/modules/email/transport";
import { parseSender as parseMailpitSender } from "@/modules/email/mailpit";

/**
 * ISS-127 AC-01/AC-02/AC-03: the provider matrix, the Reply-To contract on both
 * transports, and the "no recipient/body at info" logging rule.
 *
 * The matrix is the spec's table, written out as data. Every row is asserted in
 * one place so a change to `resolveEmailTransport` that "fixes" one case and
 * breaks another shows up as a failing row rather than a passing suite.
 */

interface MatrixRow {
  name: string;
  env: TransportEnv;
  transport: "resend" | "mailpit" | null;
  blocked: boolean;
  reason: string;
}

const MATRIX: MatrixRow[] = [
  {
    name: "production defaults to resend (inferred from the key)",
    env: { NODE_ENV: "production", RESEND_API_KEY: "re_live" },
    transport: "resend",
    blocked: false,
    reason: "inferred-resend",
  },
  {
    name: "production with EMAIL_PROVIDER=resend and a key",
    env: { NODE_ENV: "production", EMAIL_PROVIDER: "resend", RESEND_API_KEY: "re_live" },
    transport: "resend",
    blocked: false,
    reason: "resend",
  },
  {
    name: "production with EMAIL_PROVIDER=resend but no key fails closed",
    env: { NODE_ENV: "production", EMAIL_PROVIDER: "resend" },
    transport: null,
    blocked: true,
    reason: "resend-without-key",
  },
  {
    name: "production with a blank key fails closed",
    env: { NODE_ENV: "production", EMAIL_PROVIDER: "resend", RESEND_API_KEY: "   " },
    transport: null,
    blocked: true,
    reason: "resend-without-key",
  },
  {
    name: "production with nothing configured cannot deliver",
    env: { NODE_ENV: "production" },
    transport: null,
    blocked: true,
    reason: "no-transport",
  },
  {
    name: "production rejects mailpit",
    env: { NODE_ENV: "production", EMAIL_PROVIDER: "mailpit" },
    transport: null,
    blocked: true,
    reason: "mailpit-in-production",
  },
  {
    name: "production honours the explicit staging escape hatch",
    env: {
      NODE_ENV: "production",
      EMAIL_PROVIDER: "mailpit",
      EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "true",
    },
    transport: "mailpit",
    blocked: false,
    reason: "mailpit-override",
  },
  {
    name: "the escape hatch requires the literal true (typos keep the block)",
    env: {
      NODE_ENV: "production",
      EMAIL_PROVIDER: "mailpit",
      EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "yes",
    },
    transport: null,
    blocked: true,
    reason: "mailpit-in-production",
  },
  {
    name: "the escape hatch does not rescue smtp in production",
    env: {
      NODE_ENV: "production",
      EMAIL_PROVIDER: "smtp",
      SMTP_HOST: "smtp.example.test",
      EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "true",
    },
    transport: null,
    blocked: true,
    reason: "smtp-unsupported",
  },
  {
    name: "smtp is a legacy alias for mailpit outside production",
    env: { NODE_ENV: "development", EMAIL_PROVIDER: "smtp" },
    transport: "mailpit",
    blocked: false,
    reason: "smtp-local",
  },
  {
    name: "development defaults to mailpit",
    env: { NODE_ENV: "development" },
    transport: "mailpit",
    blocked: false,
    reason: "inferred-mailpit",
  },
  {
    name: "test defaults to mailpit",
    env: { NODE_ENV: "test" },
    transport: "mailpit",
    blocked: false,
    reason: "inferred-mailpit",
  },
  {
    name: "development can still choose mailpit explicitly",
    env: { NODE_ENV: "development", EMAIL_PROVIDER: "mailpit" },
    transport: "mailpit",
    blocked: false,
    reason: "mailpit-local",
  },
  {
    name: "an unknown provider is reported, not ignored",
    env: { NODE_ENV: "production", EMAIL_PROVIDER: "postmark" },
    transport: null,
    blocked: true,
    reason: "unknown-selection",
  },
];

describe("Unit: email provider matrix (ISS-127 AC-01/AC-02)", () => {
  it.each(MATRIX)("$name", ({ env, transport, blocked, reason }) => {
    const decision = resolveEmailTransport(env);
    expect(decision.transport).toBe(transport);
    expect(decision.blocked).toBe(blocked);
    expect(decision.reason).toBe(reason);
    // Every decision carries an operator-readable explanation; a blocked
    // deploy that says only "blocked" costs an hour of guessing.
    expect(decision.detail.length).toBeGreaterThan(10);
  });

  it("only the literal true opens the escape hatch", () => {
    expect(mailpitOverrideEnabled({ EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: "true" })).toBe(true);
    expect(mailpitOverrideEnabled({ EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: " TRUE " })).toBe(true);
    for (const value of ["", "1", "yes", "on", "false", "0", "truthy"]) {
      expect(
        mailpitOverrideEnabled({ EMAIL_ALLOW_MAILPIT_IN_PRODUCTION: value }),
        `value ${JSON.stringify(value)}`,
      ).toBe(false);
    }
    expect(mailpitOverrideEnabled({})).toBe(false);
  });

  it("never resolves to mailpit in production without the override", () => {
    // The G-S04 invariant, restated as a sweep so a new branch cannot reintroduce
    // the silent capture.
    const productionEnvs: TransportEnv[] = [
      { NODE_ENV: "production" },
      { NODE_ENV: "production", EMAIL_PROVIDER: "mailpit" },
      { NODE_ENV: "production", EMAIL_PROVIDER: "smtp" },
      {
        NODE_ENV: "production",
        EMAIL_PROVIDER: "mailpit",
        MAILPIT_URL: "https://mail.example.test",
      },
    ];
    for (const env of productionEnvs) {
      const decision = resolveEmailTransport(env);
      if (decision.transport === "mailpit") {
        expect(decision.reason).toBe("mailpit-override");
      }
    }
  });
});

describe("Unit: replyTo on both transports (ISS-127 AC-03)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sends `reply_to` to Resend only when requested", async () => {
    const { sendResendEmail } = await import("@/modules/email/resend");
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => {
        bodies.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ id: "re_1" }), { status: 200 });
      }),
    );

    await sendResendEmail(
      {
        to: "buyer@example.test",
        from: "Store <orders@shop.test>",
        replyTo: "visitor@example.test",
        subject: "s",
        html: "<p>x</p>",
      },
      "re_key",
    );
    expect(bodies[0]).toMatchObject({ reply_to: "visitor@example.test" });
    // The visitor is never put in `from`: sending as the customer would break
    // SPF/DKIM alignment and turn the form into a relay (F-S02).
    expect(bodies[0]!.from).toBe("Store <orders@shop.test>");

    bodies.length = 0;
    await sendResendEmail(
      {
        to: "buyer@example.test",
        from: "Store <orders@shop.test>",
        subject: "s",
        html: "<p>x</p>",
      },
      "re_key",
    );
    expect("reply_to" in bodies[0]!).toBe(false);
  });

  it("sends `ReplyTo` to Mailpit only when requested, parsed into its structured shape", async () => {
    const { sendMailpitEmail } = await import("@/modules/email/mailpit");
    const bodies: Array<Record<string, unknown>> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init: { body: string }) => {
        bodies.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ ID: "m_1" }), { status: 200 });
      }),
    );

    await sendMailpitEmail({
      to: "buyer@example.test",
      from: "Store <orders@shop.test>",
      replyTo: "visitor@example.test",
      subject: "s",
      html: "<p>x</p>",
    });
    expect(bodies[0]!.ReplyTo).toEqual([{ Email: "visitor@example.test" }]);
    expect(bodies[0]!.From).toEqual({ Email: "orders@shop.test", Name: "Store" });

    bodies.length = 0;
    await sendMailpitEmail({
      to: "buyer@example.test",
      from: "orders@shop.test",
      subject: "s",
      html: "<p>x</p>",
    });
    expect("ReplyTo" in bodies[0]!).toBe(false);
  });

  it("parses a formatted sender into Mailpit's structured address", () => {
    expect(parseMailpitSender('"Store" <inbox@shop.test>')).toEqual({
      email: "inbox@shop.test",
      name: "Store",
    });
    expect(parseMailpitSender("inbox@shop.test")).toEqual({ email: "inbox@shop.test" });
  });
});

describe("Unit: transport delivery failures (ISS-127 AC-02)", () => {
  it("refuses to fall back to Mailpit when Resend has no key", async () => {
    const sendMailpit = vi.fn();
    const sendResend = vi.fn();
    await expect(
      deliver(
        "resend",
        { to: "a@b.test", subject: "s", html: "<p>x</p>" },
        {
          resendApiKey: undefined,
          sendMailpit,
          sendResend,
        },
      ),
    ).rejects.toThrow(/RESEND_API_KEY/);
    expect(sendMailpit).not.toHaveBeenCalled();
  });

  it("propagates a Resend rejection instead of reporting success", async () => {
    await expect(
      deliver(
        "resend",
        { to: "a@b.test", subject: "s", html: "<p>x</p>" },
        {
          resendApiKey: "re_key",
          sendMailpit: vi.fn(),
          sendResend: vi.fn().mockRejectedValue(new Error("Resend API error (422): invalid from")),
        },
      ),
    ).rejects.toThrow(/422/);
  });
});

/**
 * AC-03 (no PII logging). The transports and the contact/newsletter services
 * must not log a recipient address or a message body at any level. The rule is
 * enforced repository-wide by `tests/unit/no-pii-logs.test.ts`; this assertion
 * keeps the two transports honest at the point where the address is in scope.
 */
describe("Unit: transports log nothing about the message (ISS-127 AC-03)", () => {
  it("completes both transports without touching the console", async () => {
    const spies = [
      vi.spyOn(console, "log").mockImplementation(() => {}),
      vi.spyOn(console, "info").mockImplementation(() => {}),
      vi.spyOn(console, "warn").mockImplementation(() => {}),
      vi.spyOn(console, "error").mockImplementation(() => {}),
      vi.spyOn(console, "debug").mockImplementation(() => {}),
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ id: "x", ID: "x" }), { status: 200 })),
    );
    try {
      const { sendResendEmail } = await import("@/modules/email/resend");
      const { sendMailpitEmail } = await import("@/modules/email/mailpit");
      const message = {
        to: "buyer@example.test",
        from: "Store <orders@shop.test>",
        replyTo: "visitor@example.test",
        subject: "Order ORD-1",
        html: "<p>secret body</p>",
        text: "secret body",
      };
      await sendResendEmail(message, "re_key");
      await sendMailpitEmail(message);
      for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
      spies.forEach((spy) => spy.mockRestore());
    }
  });
});
