import { describe, expect, it, vi } from "vitest";
import { deliver, resolveEmailTransport } from "../../src/modules/email/transport";

/**
 * ISS-211 / G-S04.
 *
 * The defect was a disagreement: the release gate required `SMTP_HOST`, the
 * runtime read `MAILPIT_URL`/`RESEND_API_KEY`, and production fell through to
 * Mailpit whenever Resend was unconfigured. These assert that one function
 * decides, and that its answer is the honest one.
 */
describe("Unit: email transport selection (ISS-211 / G-S04)", () => {
  it("never resolves to Mailpit in production", () => {
    for (const env of [
      { NODE_ENV: "production" },
      { NODE_ENV: "production", EMAIL_PROVIDER: "mailpit" },
      { NODE_ENV: "production", EMAIL_PROVIDER: "smtp", SMTP_HOST: "smtp.example.com" },
      { NODE_ENV: "production", EMAIL_PROVIDER: "resend" },
    ]) {
      const decision = resolveEmailTransport(env);
      expect(decision.transport).not.toBe("mailpit");
      expect(decision.blocked).toBe(true);
    }
  });

  it("selects Resend in production only with a key", () => {
    expect(
      resolveEmailTransport({
        NODE_ENV: "production",
        EMAIL_PROVIDER: "resend",
        RESEND_API_KEY: "re_x",
      }),
    ).toMatchObject({ transport: "resend", blocked: false });
    expect(resolveEmailTransport({ NODE_ENV: "production", RESEND_API_KEY: "re_x" })).toMatchObject(
      { transport: "resend", blocked: false, reason: "inferred-resend" },
    );
  });

  it("treats the historical EMAIL_PROVIDER=smtp as Mailpit locally and as an error in production", () => {
    expect(
      resolveEmailTransport({ NODE_ENV: "development", EMAIL_PROVIDER: "smtp" }),
    ).toMatchObject({
      transport: "mailpit",
      blocked: false,
    });
    // This is the G-S04 trap in one assertion: the old gate demanded SMTP_HOST
    // here and no code ever read it.
    const prod = resolveEmailTransport({
      NODE_ENV: "production",
      EMAIL_PROVIDER: "smtp",
      SMTP_HOST: "smtp.resend.com",
      SMTP_PORT: "587",
    });
    expect(prod.blocked).toBe(true);
    expect(prod.detail).toContain("no SMTP transport is implemented");
  });

  it("defaults to Mailpit outside production, matching the sandbox and CI", () => {
    expect(resolveEmailTransport({ NODE_ENV: "test" })).toMatchObject({
      transport: "mailpit",
      blocked: false,
      reason: "inferred-mailpit",
    });
    expect(resolveEmailTransport({})).toMatchObject({ transport: "mailpit", blocked: false });
  });

  it("reports an unknown selection instead of silently ignoring it", () => {
    const decision = resolveEmailTransport({ NODE_ENV: "production", EMAIL_PROVIDER: "postmark" });
    expect(decision).toMatchObject({ transport: null, blocked: true, reason: "unknown-selection" });
    expect(decision.detail).toContain("postmark");
  });

  it("ignores a key that is present but blank", () => {
    expect(
      resolveEmailTransport({
        NODE_ENV: "production",
        EMAIL_PROVIDER: "resend",
        RESEND_API_KEY: "   ",
      }).blocked,
    ).toBe(true);
  });

  describe("deliver()", () => {
    const options = { to: "a@b.test", subject: "s", html: "<p>x</p>" };
    const deps = () =>
      ({
        resendApiKey: "re_key",
        sendMailpit: vi.fn().mockResolvedValue({ id: "m", provider: "mailpit", success: true }),
        sendResend: vi.fn().mockResolvedValue({ id: "r", provider: "resend", success: true }),
      }) as const;

    it("dispatches to Resend with the key", async () => {
      const d = deps();
      const result = await deliver("resend", options, d);
      expect(result.provider).toBe("resend");
      expect(d.sendResend).toHaveBeenCalledWith(options, "re_key");
      expect(d.sendMailpit).not.toHaveBeenCalled();
    });

    it("dispatches to Mailpit for local runs", async () => {
      const d = deps();
      const result = await deliver("mailpit", options, d);
      expect(result.provider).toBe("mailpit");
      expect(d.sendResend).not.toHaveBeenCalled();
    });

    it("refuses to fall back to Mailpit when Resend is selected without a key", async () => {
      const d = { ...deps(), resendApiKey: undefined };
      await expect(deliver("resend", options, d)).rejects.toThrow(/RESEND_API_KEY/);
      expect(d.sendMailpit).not.toHaveBeenCalled();
    });

    it("refuses the unimplemented smtp transport instead of pretending", async () => {
      const d = deps();
      await expect(deliver("smtp", options, d)).rejects.toThrow(/not implemented/);
      expect(d.sendMailpit).not.toHaveBeenCalled();
      expect(d.sendResend).not.toHaveBeenCalled();
    });
  });
});
