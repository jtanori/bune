import { afterAll, describe, expect, it, vi } from "vitest";
import { db } from "@/infrastructure/db/client";
import { newsletterSubscribers, rateLimitBuckets } from "@/infrastructure/db/schema";
import { subscribeNewsletterAction } from "@/app/actions/newsletter";
import { and, eq, like } from "drizzle-orm";
import { unsubscribeNewsletter } from "@/modules/marketing/newsletter-service";

// Calls below invoke the server action without Next's request store.
vi.mock("next/headers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/headers")>()),
  headers: async () => new Headers(),
}));

/**
 * ISS-114 Phase 2 (SEO-AC-04) built newsletter lead capture; ISS-127 Phase B
 * added the lifecycle. This suite proves the parts that need the real stack:
 * case-insensitive identity, consent capture, the status/timestamp transitions,
 * and that nothing ever deletes a row.
 *
 * Every call goes through the **server action**, so the consent normalization
 * (`"on"` from a checkbox → accepted) and the privacy-version resolution are
 * exercised end to end, not stubbed.
 */
describe("Integration: Newsletter subscription (ISS-114, ISS-127)", () => {
  const stamp = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const domain = `newsletter-${stamp}.test`;
  /** Unique per test, so the shared DB limiter never carries a count across. */
  let sequence = 0;

  function formData(fields: Record<string, string>): FormData {
    const fd = new FormData();
    for (const [key, value] of Object.entries(fields)) fd.set(key, value);
    return fd;
  }

  /** A valid submission: email + explicit consent, as the form posts them. */
  function signup(fields: Record<string, string> = {}, options: { consent?: string } = {}) {
    sequence += 1;
    return formData({
      source: "footer",
      website: "",
      consent: options.consent ?? "on",
      ...fields,
    });
  }

  async function rowsFor(emailPattern: string) {
    return db
      .select()
      .from(newsletterSubscribers)
      .where(like(newsletterSubscribers.email, emailPattern));
  }

  afterAll(async () => {
    await db.delete(newsletterSubscribers).where(like(newsletterSubscribers.email, `%@${domain}`));
    await db.delete(rateLimitBuckets).where(like(rateLimitBuckets.key, "newsletter:%"));
  });

  it("persists a normalized (lowercased) email and reports subscribed", async () => {
    const result = await subscribeNewsletterAction(
      signup({ email: `First.Name@${domain.toUpperCase()}` }),
    );
    expect(result.status).toBe("subscribed");

    const rows = await rowsFor(`first.name@${domain}`);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBe(`first.name@${domain}`);
    // ISS-127 AC-04/05: the lifecycle starts subscribed, with the accepted
    // privacy version and the timestamp the subscription began.
    expect(rows[0]!.status).toBe("subscribed");
    expect(rows[0]!.consentVersion).toBeTruthy();
    expect(rows[0]!.subscribedAt).toBeInstanceOf(Date);
    expect(rows[0]!.unsubscribedAt).toBeNull();
  });

  it("reports duplicate (no 500) for the same email in different case, keeping exactly one row", async () => {
    const email = `dupe-check@${domain}`;
    const first = await subscribeNewsletterAction(signup({ email }));
    expect(first.status).toBe("subscribed");

    // Same address, different case + surrounding whitespace.
    const second = await subscribeNewsletterAction(signup({ email: `  DUPE-CHECK@${domain}  ` }));
    expect(second.status).toBe("duplicate");

    const rows = await rowsFor(`dupe-check@${domain}`);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBe(email);
  });

  it("rejects invalid emails without writing a row", async () => {
    const before = await rowsFor(`%@${domain}`);
    const result = await subscribeNewsletterAction(signup({ email: "definitely-not-an-email" }));
    expect(result.status).toBe("invalid");
    const after = await rowsFor(`%@${domain}`);
    expect(after).toHaveLength(before.length);
  });

  it("refuses a signup without explicit consent and writes nothing", async () => {
    // The server check, not the browser's `required` attribute: a headless
    // POST with no checkbox must be a refusal.
    const result = await subscribeNewsletterAction(
      formData({ email: `no-consent@${domain}`, source: "footer", website: "" }),
    );
    expect(result.status).toBe("consent_required");
    expect(await rowsFor(`no-consent@${domain}`)).toHaveLength(0);

    // Any non-affirmative value is a refusal too — never a default.
    const refused = await subscribeNewsletterAction(
      signup({ email: `refused@${domain}` }, { consent: "false" }),
    );
    expect(refused.status).toBe("consent_required");
    expect(await rowsFor(`refused@${domain}`)).toHaveLength(0);
  });

  it("drops honeypot submissions silently (pretend success, no row)", async () => {
    const honeypotEmail = `bot@${domain}`;
    const result = await subscribeNewsletterAction(
      formData({ email: honeypotEmail, website: "http://spam.example", consent: "on" }),
    );
    // Mimics success so bots get no signal…
    expect(result.status).toBe("subscribed");
    // …but nothing is persisted.
    const rows = await rowsFor(`bot@${domain}`);
    expect(rows).toHaveLength(0);
  });

  it("defaults the source to 'footer' when the field is absent", async () => {
    const result = await subscribeNewsletterAction(
      formData({ email: `no-source@${domain}`, consent: "on" }),
    );
    expect(result.status).toBe("subscribed");

    const [row] = await db
      .select({ source: newsletterSubscribers.source })
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.email, `no-source@${domain}`));
    expect(row?.source).toBe("footer");
  });

  it("unsubscribes without deleting, then a re-subscribe clears unsubscribed_at", async () => {
    const email = `lifecycle@${domain}`;
    expect((await subscribeNewsletterAction(signup({ email }))).status).toBe("subscribed");

    const first = await unsubscribeNewsletter({ email, consentVersion: "any" });
    expect(first).toBe("unsubscribed");

    const [unsubscribed] = await rowsFor(email);
    expect(unsubscribed!.status).toBe("unsubscribed");
    expect(unsubscribed!.unsubscribedAt).toBeInstanceOf(Date);

    // Idempotent: a second unsubscribe (double click, reload) is a success.
    expect(await unsubscribeNewsletter({ email })).toBe("already_unsubscribed");

    // Opting back in is a distinct transition and clears the exit stamp.
    const resubscribed = await subscribeNewsletterAction(signup({ email }));
    expect(resubscribed.status).toBe("resubscribed");

    const [back] = await rowsFor(email);
    expect(back!.status).toBe("subscribed");
    expect(back!.unsubscribedAt).toBeNull();
    // Still exactly one row: the address was never duplicated.
    expect((await rowsFor(email)).length).toBe(1);
  });

  it("keeps a pre-lifecycle row working (legacy backfill semantics)", async () => {
    // A row written before migration 0012 carries no consent version; the
    // backfill marked it `subscribed` with `subscribed_at = created_at`. Insert
    // the shape the backfill produced and prove the service still treats it as
    // a live subscription.
    const email = `legacy@${domain}`;
    await db.insert(newsletterSubscribers).values({
      email,
      source: "legacy-import",
      status: "subscribed",
      consentVersion: "legacy",
      subscribedAt: new Date("2026-01-01T00:00:00.000Z"),
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    });

    expect(await unsubscribeNewsletter({ email })).toBe("unsubscribed");
    const [row] = await db
      .select()
      .from(newsletterSubscribers)
      .where(
        and(
          eq(newsletterSubscribers.email, email),
          eq(newsletterSubscribers.status, "unsubscribed"),
        ),
      );
    expect(row).toBeTruthy();
  });
});
