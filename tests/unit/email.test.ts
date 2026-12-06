import { afterEach, describe, it, expect, vi } from "vitest";
import { renderOrderConfirmationEmail } from "../../src/modules/email/templates/order-confirmation";

describe("Email Template Unit Tests", () => {
  it("renders order confirmation receipt HTML and plaintext accurately", () => {
    const rendered = renderOrderConfirmationEmail({
      orderNumber: "ORD-TEST-001",
      customerEmail: "user@example.com",
      currency: "USD",
      subtotalInCents: 5900,
      shippingInCents: 500,
      taxInCents: 944,
      totalInCents: 7344,
      items: [
        {
          productTitle: "Classic Commerce Hoodie",
          variantName: "Medium / Black",
          quantity: 1,
          unitPriceInCents: 5900,
          totalPriceInCents: 5900,
        },
      ],
      shippingAddress: {
        fullName: "Jane Doe",
        line1: "123 Market St",
        city: "San Francisco",
        state: "CA",
        postalCode: "94105",
        country: "US",
      },
    });

    expect(rendered.subject).toContain("ORD-TEST-001");
    expect(rendered.html).toContain("ORD-TEST-001");
    expect(rendered.html).toContain("Classic Commerce Hoodie");
    expect(rendered.html).toContain("$59.00");
    expect(rendered.html).toContain("$73.44");
    expect(rendered.text).toContain("Total: $73.44");
  });
});

describe("Mailpit transport payload (ISS-167)", () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  function captureFetch(response: unknown) {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      calls.push({ url: String(url), init });
      return {
        ok: true,
        status: 200,
        json: async () => response,
        text: async () => "",
      } as unknown as Response;
    }) as typeof fetch;
    return calls;
  }

  it("puts a bare address in From and the visitor in ReplyTo", async () => {
    const { sendMailpitEmail } = await import("../../src/modules/email/mailpit");
    const calls = captureFetch({ ID: "msg-1" });

    await sendMailpitEmail({
      to: "inbox@shop.test",
      from: '"Store" <inbox@shop.test>',
      replyTo: "ada@buyer.test",
      subject: "[Contact] Delayed order",
      html: "<p>hi</p>",
      text: "hi",
    });

    const body = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
    // Regression: passing `"Store" <addr>` straight through produced an
    // unusable From on the wire; the transport must extract the address.
    expect(body.From).toMatchObject({ Email: "inbox@shop.test", Name: "Store" });
    expect(body.ReplyTo).toEqual([{ Email: "ada@buyer.test" }]);
    expect(JSON.stringify(body.From)).not.toContain("ada@buyer.test");
  });

  it("omits ReplyTo when the caller does not ask for it", async () => {
    const { sendMailpitEmail } = await import("../../src/modules/email/mailpit");
    const calls = captureFetch({ ID: "msg-2" });

    await sendMailpitEmail({ to: "buyer@test", subject: "Order", html: "<p>x</p>" });

    const body = JSON.parse(String(calls[0]!.init.body)) as Record<string, unknown>;
    expect("ReplyTo" in body).toBe(false);
  });
});

/**
 * ISS-182 / G-S08: the sender address is an admin setting. Before the fix the
 * transports read `process.env.EMAIL_FROM` directly, so an operator could save
 * a sender in the configuration screen and mail would keep using the env value.
 * These assertions pin the resolution order: explicit option > stored setting >
 * transport default, and never the environment.
 */
describe("Email sender resolution (ISS-182)", () => {
  it("passes the sender resolved from settings through to the transport", async () => {
    const calls: string[] = [];
    vi.resetModules();
    vi.doMock("@/modules/settings/service", () => ({
      getSetting: vi.fn(async () => "Store <hello@store.test>"),
    }));
    vi.doMock("../../src/modules/email/mailpit", () => ({
      sendMailpitEmail: vi.fn(async (options: { from?: string }) => {
        calls.push(String(options.from));
        return { success: true, provider: "mailpit" };
      }),
    }));
    vi.stubEnv("RESEND_API_KEY", "");

    const { EmailService } = await import("../../src/modules/email/service");
    const service = new EmailService();
    await service.send({ to: "a@b.test", subject: "s", html: "<p>x</p>" });

    expect(calls).toEqual(["Store <hello@store.test>"]);
    vi.doUnmock("@/modules/settings/service");
    vi.doUnmock("../../src/modules/email/mailpit");
    vi.unstubAllEnvs();
  });

  it("keeps an explicitly supplied sender rather than the setting", async () => {
    const calls: string[] = [];
    vi.resetModules();
    vi.doMock("@/modules/settings/service", () => ({
      getSetting: vi.fn(async () => "Store <hello@store.test>"),
    }));
    vi.doMock("../../src/modules/email/mailpit", () => ({
      sendMailpitEmail: vi.fn(async (options: { from?: string }) => {
        calls.push(String(options.from));
        return { success: true, provider: "mailpit" };
      }),
    }));
    vi.stubEnv("RESEND_API_KEY", "");

    const { EmailService } = await import("../../src/modules/email/service");
    const service = new EmailService();
    await service.send({
      from: "Override <o@b.test>",
      to: "a@b.test",
      subject: "s",
      html: "<p>x</p>",
    });

    expect(calls).toEqual(["Override <o@b.test>"]);
    vi.doUnmock("@/modules/settings/service");
    vi.doUnmock("../../src/modules/email/mailpit");
    vi.unstubAllEnvs();
  });

  it("still sends when the settings layer fails", async () => {
    vi.resetModules();
    const send = vi.fn(async () => ({ success: true, provider: "mailpit" }));
    vi.doMock("@/modules/settings/service", () => ({
      getSetting: vi.fn(async () => {
        throw new Error("db down");
      }),
    }));
    vi.doMock("../../src/modules/email/mailpit", () => ({ sendMailpitEmail: send }));
    vi.stubEnv("RESEND_API_KEY", "");

    const { EmailService } = await import("../../src/modules/email/service");
    await new EmailService().send({ to: "a@b.test", subject: "s", html: "<p>x</p>" });

    expect(send).toHaveBeenCalledTimes(1);
    vi.doUnmock("@/modules/settings/service");
    vi.doUnmock("../../src/modules/email/mailpit");
    vi.unstubAllEnvs();
  });
});
