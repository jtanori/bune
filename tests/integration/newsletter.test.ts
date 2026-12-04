import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/infrastructure/db/client";
import { newsletterSubscribers } from "@/infrastructure/db/schema";
import { subscribeNewsletterAction } from "@/app/actions/newsletter";
import { eq, like } from "drizzle-orm";

/**
 * ISS-114 Phase 2 (SEO-AC-04): newsletter lead capture against the real
 * PostgreSQL stack — case-insensitive duplicate protection, invalid-email
 * rejection, and silent honeypot drops.
 */
describe("Integration: Newsletter subscription (ISS-114)", () => {
  const stamp = `${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const domain = `newsletter-${stamp}.test`;

  function formData(fields: Record<string, string>): FormData {
    const fd = new FormData();
    for (const [key, value] of Object.entries(fields)) fd.set(key, value);
    return fd;
  }

  async function rowsFor(emailPattern: string) {
    return db
      .select({ email: newsletterSubscribers.email })
      .from(newsletterSubscribers)
      .where(like(newsletterSubscribers.email, emailPattern));
  }

  afterAll(async () => {
    await db
      .delete(newsletterSubscribers)
      .where(like(newsletterSubscribers.email, `%@${domain}`));
  });

  it("persists a normalized (lowercased) email and reports subscribed", async () => {
    const result = await subscribeNewsletterAction(
      formData({ email: `First.Name@${domain.toUpperCase()}`, source: "footer" }),
    );
    expect(result.status).toBe("subscribed");

    const rows = await rowsFor(`first.name@${domain}`);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBe(`first.name@${domain}`);
  });

  it("reports duplicate (no 500) for the same email in different case, keeping exactly one row", async () => {
    const email = `dupe-check@${domain}`;
    const first = await subscribeNewsletterAction(formData({ email }));
    expect(first.status).toBe("subscribed");

    // Same address, different case + surrounding whitespace.
    const second = await subscribeNewsletterAction(
      formData({ email: `  DUPE-CHECK@${domain}  ` }),
    );
    expect(second.status).toBe("duplicate");

    const rows = await rowsFor(`dupe-check@${domain}`);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.email).toBe(email);
  });

  it("rejects invalid emails without writing a row", async () => {
    const before = await rowsFor(`%@${domain}`);
    const result = await subscribeNewsletterAction(
      formData({ email: "definitely-not-an-email" }),
    );
    expect(result.status).toBe("invalid");
    const after = await rowsFor(`%@${domain}`);
    expect(after).toHaveLength(before.length);
  });

  it("drops honeypot submissions silently (pretend success, no row)", async () => {
    const honeypotEmail = `bot@${domain}`;
    const result = await subscribeNewsletterAction(
      formData({ email: honeypotEmail, website: "http://spam.example" }),
    );
    // Mimics success so bots get no signal…
    expect(result.status).toBe("subscribed");
    // …but nothing is persisted.
    const rows = await rowsFor(`bot@${domain}`);
    expect(rows).toHaveLength(0);
  });

  it("defaults the source to 'footer' when the field is absent", async () => {
    const result = await subscribeNewsletterAction(formData({ email: `no-source@${domain}` }));
    expect(result.status).toBe("subscribed");

    const [row] = await db
      .select({ source: newsletterSubscribers.source })
      .from(newsletterSubscribers)
      .where(eq(newsletterSubscribers.email, `no-source@${domain}`));
    expect(row?.source).toBe("footer");
  });
});
