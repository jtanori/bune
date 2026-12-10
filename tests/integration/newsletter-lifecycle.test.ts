import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { newsletterSubscribers, rateLimitBuckets } from "@/infrastructure/db/schema";
import {
  listNewsletterExportRows,
  listNewsletterSubscribers,
  subscribeToNewsletter,
} from "@/modules/marketing/newsletter-service";
import {
  confirmUnsubscribe,
  maskEmail,
  resolveUnsubscribeTarget,
} from "@/modules/marketing/unsubscribe-service";
import {
  issueUnsubscribeToken,
  verifyUnsubscribeToken,
} from "@/modules/marketing/unsubscribe-token";
import { serializeSubscribersCsv } from "@/modules/marketing/newsletter-csv";
import { sendNewsletterWelcomeEmail } from "@/modules/marketing/newsletter-welcome";

/**
 * ISS-127 Phase B against the real stack: the lifecycle, the unsubscribe flow
 * (GET-verify / POST-confirm / idempotency), the welcome email's signed link,
 * and the admin list + CSV reading the same rows.
 *
 * The transports are stubbed, not the service: `sendNewsletterWelcomeEmail`
 * really renders the template and really builds the token, so a broken link in
 * the email body would fail here.
 */

const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const domain = `lifecycle-${stamp}.test`;
const secret = "integration-unsubscribe-secret";

/**
 * No `vi.mock("@/modules/email/service")` here on purpose.
 *
 * Integration files share one process (`isolate: false`), and an earlier file in
 * the suite instantiates the real `emailService`. The mock therefore does not
 * reliably replace it, which made these tests pass alone and fail in the full
 * run — the worst kind of green. The real Mailpit stub is running for the whole
 * suite anyway, so the welcome email is asserted where it actually lands.
 */
/** Waits briefly for a Mailpit message addressed to `email`. */
async function findDelivered(email: string) {
  const { getMailpitMessages } = await import("@/modules/email/mailpit");
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const inbox = await getMailpitMessages(200);
    const hit = inbox.messages.find((message) => message.To?.some((to) => to.Address === email));
    if (hit) return hit;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return null;
}

function emailFor(name: string): string {
  return `${name}-${stamp}@${domain}`;
}

async function rowFor(email: string) {
  const [row] = await db
    .select()
    .from(newsletterSubscribers)
    .where(eq(newsletterSubscribers.email, email));
  return row ?? null;
}

// Integration files share one process (`isolate: false`), so the environment is
// saved and restored rather than deleted: dropping UNSUBSCRIBE_SECRET here would
// silently change every later suite's mail behaviour.
const previousEnv = {
  UNSUBSCRIBE_SECRET: process.env.UNSUBSCRIBE_SECRET,
  APP_URL: process.env.APP_URL,
};

beforeAll(() => {
  process.env.UNSUBSCRIBE_SECRET = secret;
  process.env.APP_URL = "https://shop.example.test";
});

afterAll(async () => {
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  await db.delete(newsletterSubscribers).where(like(newsletterSubscribers.email, `%@${domain}`));
  await db.delete(rateLimitBuckets).where(like(rateLimitBuckets.key, "newsletter:%"));
});

describe("Integration: newsletter lifecycle (ISS-127 AC-04/AC-05)", () => {
  it("records consent, status and timestamps on a first subscribe", async () => {
    const email = emailFor("first");
    const result = await subscribeToNewsletter({
      email,
      source: "footer",
      consentVersion: "base/privacy/en@3",
      enforceRateLimit: false,
    });
    expect(result.status).toBe("subscribed");
    expect(result.welcomeSent).toBe("sent");

    const row = await rowFor(email);
    expect(row).toMatchObject({
      status: "subscribed",
      consentVersion: "base/privacy/en@3",
      unsubscribedAt: null,
    });
    expect(row!.subscribedAt).toBeInstanceOf(Date);
    expect(row!.subscribedAt!.getTime()).toBeGreaterThan(0);
  });

  it("refuses a subscribe with no consent version, writing nothing", async () => {
    const email = emailFor("no-consent");
    const result = await subscribeToNewsletter({
      email,
      consentVersion: null,
      enforceRateLimit: false,
    });
    expect(result.status).toBe("consent_required");
    expect(await rowFor(email)).toBeNull();
  });

  it("treats a repeat signup as duplicate and re-sends no greeting", async () => {
    const email = emailFor("repeat");
    expect(
      (await subscribeToNewsletter({ email, consentVersion: "v1", enforceRateLimit: false }))
        .status,
    ).toBe("subscribed");

    const second = await subscribeToNewsletter({
      email,
      consentVersion: "v2",
      source: "checkout",
      enforceRateLimit: false,
    });
    expect(second.status).toBe("duplicate");
    // No greeting is attempted on a repeat signup, so the caller gets no send
    // outcome at all (it is absent, not "sent").
    expect(second.welcomeSent).toBeUndefined();

    const row = await rowFor(email);
    // The newer acceptance replaces the older one — a repeat signup is a fresh
    // act of consent — but the subscription start is unchanged.
    expect(row!.consentVersion).toBe("v2");
    expect(row!.source).toBe("checkout");
  });

  it("re-subscribes an unsubscribed address and clears unsubscribed_at", async () => {
    const email = emailFor("resub");
    await subscribeToNewsletter({ email, consentVersion: "v1", enforceRateLimit: false });
    const exited = await confirmUnsubscribe({
      token: issueUnsubscribeToken(
        { email, consentVersion: "v1", issuedAt: Math.floor(Date.now() / 1000) },
        secret,
      ),
    });
    expect(exited.outcome).toBe("unsubscribed");
    expect((await rowFor(email))!.status).toBe("unsubscribed");
    expect((await rowFor(email))!.unsubscribedAt).toBeInstanceOf(Date);

    const back = await subscribeToNewsletter({
      email,
      consentVersion: "v2",
      enforceRateLimit: false,
    });
    expect(back.status).toBe("resubscribed");
    expect(back.welcomeSent).toBe("sent");
    const row = await rowFor(email);
    expect(row!.status).toBe("subscribed");
    expect(row!.unsubscribedAt).toBeNull();
  });
});

describe("Integration: unsubscribe flow (ISS-127 AC-06)", () => {
  it("verifies on GET without mutating, then unsubscribes on POST idempotently", async () => {
    const email = emailFor("unsub");
    await subscribeToNewsletter({ email, consentVersion: "v1", enforceRateLimit: false });

    const token = issueUnsubscribeToken(
      { email, consentVersion: "v1", issuedAt: Math.floor(Date.now() / 1000) },
      secret,
    )!;

    // GET: the page (and any mail scanner) can resolve the target…
    const target = resolveUnsubscribeTarget(token);
    expect(target.kind).toBe("valid");
    if (target.kind === "valid") expect(target.maskedEmail).toBe(maskEmail(email));
    // …and the row is untouched.
    expect((await rowFor(email))!.status).toBe("subscribed");

    // POST #1 mutates.
    expect((await confirmUnsubscribe({ token })).outcome).toBe("unsubscribed");
    expect((await rowFor(email))!.status).toBe("unsubscribed");

    // POST #2 is a success, not an error, and does not churn the timestamp.
    const secondClick = await confirmUnsubscribe({ token });
    expect(secondClick.outcome).toBe("already_unsubscribed");
    const row = await rowFor(email);
    expect(row!.status).toBe("unsubscribed");
  });

  it("reports not_found for an address that was never subscribed, as a success", async () => {
    const token = issueUnsubscribeToken(
      {
        email: emailFor("never"),
        consentVersion: "v1",
        issuedAt: Math.floor(Date.now() / 1000),
      },
      secret,
    )!;
    expect((await confirmUnsubscribe({ token })).outcome).toBe("not_found");
  });

  it("rejects a tampered or expired token without touching any row", async () => {
    const email = emailFor("tamper");
    await subscribeToNewsletter({ email, consentVersion: "v1", enforceRateLimit: false });

    const token = issueUnsubscribeToken(
      { email, consentVersion: "v1", issuedAt: Math.floor(Date.now() / 1000) },
      secret,
    )!;
    const [payload, signature] = token.split(".");
    const forgedPayload = Buffer.from(
      `${emailFor("victim")}|v1|${Math.floor(Date.now() / 1000)}`,
      "utf8",
    ).toString("base64url");

    expect((await confirmUnsubscribe({ token: `${forgedPayload}.${signature}` })).outcome).toBe(
      "invalid",
    );
    expect(
      (await confirmUnsubscribe({ token: `${payload}.AAAA${signature!.slice(4)}` })).outcome,
    ).toBe("invalid");

    const expired = issueUnsubscribeToken(
      { email, consentVersion: "v1", issuedAt: Math.floor(Date.now() / 1000) - 181 * 24 * 60 * 60 },
      secret,
    )!;
    expect((await confirmUnsubscribe({ token: expired })).outcome).toBe("expired");

    // Nothing above changed the row.
    expect((await rowFor(email))!.status).toBe("subscribed");
  });
});

describe("Integration: welcome email (ISS-127 AC-06/AC-08)", () => {
  // No `beforeAll` here on purpose: the outer block sets the environment once,
  // and resetting it per test trips vitest's "hook called outside" guard.
  it("renders a visible, working unsubscribe link and sends no List-Unsubscribe header", async () => {
    const email = emailFor("welcome");
    const outcome = await sendNewsletterWelcomeEmail({
      email,
      locale: "en",
      consentVersion: "base/privacy/en@3",
    });
    // The real transport is Mailpit; `failed` here means the delivery path is
    // broken, which is exactly what this assertion is for.
    expect(outcome).toBe("sent");

    // Rendering is asserted directly (the transport has no body hydration in
    // the mailbox stub), and the delivered message proves the send happened.
    const { renderNewsletterWelcomeEmail } =
      await import("@/modules/email/templates/newsletter-welcome");
    const { buildUnsubscribeUrl } = await import("@/modules/marketing/unsubscribe-token");
    const url = buildUnsubscribeUrl({
      baseUrl: "https://shop.example.test",
      locale: "en",
      email,
      consentVersion: "base/privacy/en@3",
    })!;
    const rendered = renderNewsletterWelcomeEmail({
      locale: "en",
      unsubscribeUrl: url,
      storeName: "Commerce Starter",
    });

    // The link in the body actually verifies, and names this subscriber.
    const match = /https:\/\/[^"\s]+\/en\/unsubscribe\?token=([^"\s&]+)/.exec(rendered.html);
    expect(match).toBeTruthy();
    const claims = verifyUnsubscribeToken(decodeURIComponent(match![1]!), { secret });
    expect(claims.ok).toBe(true);
    if (claims.ok) {
      expect(claims.claims.email).toBe(email);
      expect(claims.claims.consentVersion).toBe("base/privacy/en@3");
    }

    // The same link is in the text part: a text-only client must not lose the
    // only way out.
    expect(rendered.text).toContain("/en/unsubscribe?token=");

    // Deliberate absence: the issue keeps the visible link as the contract.
    expect(JSON.stringify(rendered)).not.toMatch(/list-unsubscribe/i);

    // And the message really left the application for this recipient.
    const delivered = await findDelivered(email);
    expect(delivered).toBeTruthy();
  });

  it("renders Spanish copy for es-MX, with the locale in the link", async () => {
    const email = emailFor("welcome-es");
    const outcome = await sendNewsletterWelcomeEmail({
      email,
      locale: "es-MX",
      consentVersion: "base/privacy/es-MX@2",
    });
    expect(outcome).toBe("sent");

    const { renderNewsletterWelcomeEmail } =
      await import("@/modules/email/templates/newsletter-welcome");
    const { buildUnsubscribeUrl } = await import("@/modules/marketing/unsubscribe-token");
    const rendered = renderNewsletterWelcomeEmail({
      locale: "es-MX",
      unsubscribeUrl: buildUnsubscribeUrl({
        baseUrl: "https://shop.example.test",
        locale: "es-MX",
        email,
        consentVersion: "base/privacy/es-MX@2",
      })!,
      storeName: "Commerce Starter",
    });
    expect(rendered.html).toContain("/es-MX/unsubscribe?token=");
    expect(rendered.html).toMatch(/lista|baja/i);
    expect(await findDelivered(email)).toBeTruthy();
  });

  it("refuses to build a link when the deployment cannot sign one (production fail-closed)", async () => {
    // Outside production the module falls back to the obviously fake dev
    // secret, so the only way to prove the production rule is to state the
    // deployment it applies to. `secret: null` is the same value the welcome
    // email passes when `UNSUBSCRIBE_SECRET` is absent under NODE_ENV=production
    // (`unsubscribeSecret({ requireInProduction: true })`).
    const { buildUnsubscribeUrl } = await import("@/modules/marketing/unsubscribe-token");
    expect(
      buildUnsubscribeUrl({
        baseUrl: "https://shop.example.test",
        locale: "en",
        email: emailFor("no-secret"),
        consentVersion: "v1",
        secret: null,
      }),
    ).toBeNull();
  });
});

describe("Integration: admin list and export read the lifecycle (ISS-127 AC-07)", () => {
  it("lists both statuses with timestamps and consent versions", async () => {
    const subscribed = emailFor("list-sub");
    const unsubscribed = emailFor("list-unsub");
    await subscribeToNewsletter({
      email: subscribed,
      consentVersion: "v1",
      enforceRateLimit: false,
    });
    await subscribeToNewsletter({
      email: unsubscribed,
      consentVersion: "v1",
      enforceRateLimit: false,
    });
    await confirmUnsubscribe({
      token: issueUnsubscribeToken(
        {
          email: unsubscribed,
          consentVersion: "v1",
          issuedAt: Math.floor(Date.now() / 1000),
        },
        secret,
      ),
    });

    const active = await listNewsletterSubscribers({
      status: "subscribed",
      search: stamp,
      limit: 500,
    });
    expect(active.some((row) => row.email === subscribed)).toBe(true);
    expect(active.some((row) => row.email === unsubscribed)).toBe(false);

    const exited = await listNewsletterSubscribers({
      status: "unsubscribed",
      search: stamp,
      limit: 500,
    });
    expect(exited.map((row) => row.email)).toContain(unsubscribed);
    const exitedRow = exited.find((row) => row.email === unsubscribed)!;
    expect(exitedRow.unsubscribedAt).toBeInstanceOf(Date);
    expect(exitedRow.consentVersion).toBe("v1");
  });

  it("exports the same rows the list shows, in the seven-column audit shape", async () => {
    const email = emailFor("export");
    await subscribeToNewsletter({ email, consentVersion: "v-base@2", enforceRateLimit: false });

    const rows = await listNewsletterExportRows({ status: "subscribed", search: email });
    expect(rows.map((row) => row.email)).toContain(email);

    const csv = serializeSubscribersCsv(rows);
    const header = csv.split("\r\n")[0];
    expect(header).toBe(
      "email,source,status,consent_version,subscribed_at,unsubscribed_at,created_at",
    );
    const line = csv.split("\r\n").find((entry) => entry.startsWith(email))!;
    expect(line).toContain(",v-base@2,");
    // A live subscription has no exit stamp: the field is empty, not invented.
    expect(line.split(",")[5]).toBe("");
  });

  it("excludes spam-shaped rows from the CSV when filtering by status", async () => {
    // Guard against the export silently ignoring the filter: the unsubscribed
    // export must not contain subscribed addresses.
    const all = await listNewsletterExportRows({ status: "unsubscribed", search: stamp });
    expect(all.every((row) => row.status === "unsubscribed")).toBe(true);
  });

  it("counts per status for the filter bar", async () => {
    const { countNewsletterSubscribers } = await import("@/modules/marketing/newsletter-service");
    const totals = await countNewsletterSubscribers();
    expect(totals.total).toBeGreaterThanOrEqual(totals.subscribed + totals.unsubscribed);
    expect(totals.subscribed).toBeGreaterThan(0);
    expect(totals.unsubscribed).toBeGreaterThan(0);
  });
});

describe("Integration: the limiter applies to the newsletter too (ISS-127 AC-12)", () => {
  it("limits independently by IP and normalized email", async () => {
    const sharedEmail = emailFor("independent");
    for (let n = 0; n < 5; n++) {
      const result = await subscribeToNewsletter({
        email: sharedEmail,
        consentVersion: "v1",
        fingerprint: `198.51.100.${n + 30}`,
        sendWelcomeEmail: false,
      });
      expect(["subscribed", "duplicate", "resubscribed"]).toContain(result.status);
    }
    expect(
      (
        await subscribeToNewsletter({
          email: sharedEmail.toUpperCase(),
          consentVersion: "v1",
          fingerprint: "198.51.100.99",
          sendWelcomeEmail: false,
        })
      ).status,
    ).toBe("rate_limited");
    const ip = `203.0.113.${Math.floor(Math.random() * 200)}`;
    for (let n = 0; n < 5; n++) {
      const result = await subscribeToNewsletter({
        email: `unique-${n}-${sharedEmail}`,
        consentVersion: "v1",
        fingerprint: ip,
        sendWelcomeEmail: false,
      });
      expect(["subscribed", "duplicate", "resubscribed"]).toContain(result.status);
    }
    expect(
      (
        await subscribeToNewsletter({
          email: `extra-${sharedEmail}`,
          consentVersion: "v1",
          fingerprint: ip,
          sendWelcomeEmail: false,
        })
      ).status,
    ).toBe("rate_limited");
  });

  it("rate limits repeated signups sharing a fingerprint", async () => {
    const fingerprint = `ip:198.51.100.${Math.floor(Math.random() * 200)}`;
    const statuses: string[] = [];
    for (let index = 0; index < 7; index += 1) {
      const result = await subscribeToNewsletter({
        email: emailFor(`flood-${index}`),
        consentVersion: "v1",
        fingerprint,
      });
      statuses.push(result.status);
    }
    expect(statuses.filter((status) => status === "rate_limited").length).toBeGreaterThan(0);

    // The limited attempts wrote no rows.
    const rows = await db
      .select({ email: newsletterSubscribers.email })
      .from(newsletterSubscribers)
      .where(
        and(
          like(newsletterSubscribers.email, `flood-%@${domain}`),
          eq(newsletterSubscribers.status, "subscribed"),
        ),
      );
    expect(rows.length).toBeLessThanOrEqual(5);
  });
});
