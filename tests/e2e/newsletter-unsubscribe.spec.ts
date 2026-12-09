import { test, expect } from "@playwright/test";

/**
 * ISS-127 AC-06 E2E: the unsubscribe page.
 *
 * What this spec is actually defending is the GET/POST split. A mail scanner,
 * a link-preview bot, or a browser prefetch hits the GET — the page must render
 * the confirmation form and leave the subscription untouched. Only a real
 * button press (POST) may mutate, and pressing it twice must be a success.
 *
 * The token itself is issued inside the test with the CI signing secret, which
 * is exactly how the welcome email gets one. No database seeding is needed:
 * the page resolves the token before it looks anything up.
 */

const SECRET =
  process.env.UNSUBSCRIBE_SECRET ?? "ci-only-unsubscribe-secret-not-a-production-value";

/** Minimal base64url + HMAC, mirroring `modules/marketing/unsubscribe-token.ts`. */
async function issueToken(email: string): Promise<string> {
  const { createHmac } = await import("node:crypto");
  const payload = `${email.toLowerCase()}|e2e|${Math.floor(Date.now() / 1000)}`;
  const encoded = Buffer.from(payload, "utf8").toString("base64url");
  const signature = createHmac("sha256", SECRET).update(payload, "utf8").digest("base64url");
  return `${encoded}.${signature}`;
}

test.describe("Newsletter unsubscribe (ISS-127)", () => {
  test("GET shows a masked confirmation without mutating; POST is idempotent", async ({ page }) => {
    const email = `unsub-e2e-${Date.now()}@example.test`;

    // A real subscription, through the public API with explicit consent, so the
    // flow below exercises an actual row rather than an address the list has
    // never seen (which the page reports as "nothing to unsubscribe", a
    // different — and separately asserted — outcome).
    const subscribed = await page.request.post("/api/v1/newsletter", {
      data: { email, consent: true, locale: "en", source: "e2e" },
    });
    expect(subscribed.status(), await subscribed.text()).toBe(201);

    const token = await issueToken(email);
    const url = `/en/unsubscribe?token=${encodeURIComponent(token)}`;

    await page.goto(url);

    // GET: the confirmation form is shown, with the address masked…
    await expect(page.getByTestId("unsubscribe-form")).toBeVisible({ timeout: 20_000 });
    const target = page.getByTestId("unsubscribe-target");
    await expect(target).toBeVisible();
    await expect(target).toContainText("•");
    // …and no status banner exists yet, because nothing has happened.
    await expect(page.getByTestId("unsubscribe-status-unsubscribed")).toHaveCount(0);

    // Reloading the GET (a scanner following the link twice) still mutates nothing.
    await page.reload();
    await expect(page.getByTestId("unsubscribe-form")).toBeVisible();
    await expect(page.getByTestId("unsubscribe-status-unsubscribed")).toHaveCount(0);

    // POST: the human presses the button.
    await page.getByTestId("unsubscribe-confirm").click();
    await expect(page.getByTestId("unsubscribe-status-unsubscribed")).toBeVisible({
      timeout: 20_000,
    });
    // The form is gone: the action already ran.
    await expect(page.getByTestId("unsubscribe-form")).toHaveCount(0);

    // A reload of the result keeps showing the outcome instead of re-submitting.
    await page.reload();
    await expect(page.getByTestId("unsubscribe-status-unsubscribed")).toBeVisible();

    // The row is `unsubscribed`, and a repeat confirmation says so rather than
    // failing: the page accepts the second POST and reports the honest state.
    const second = await page.request.post(
      `/api/v1/newsletter/unsubscribe?token=${encodeURIComponent(token)}`,
    );
    expect(second.status()).toBe(200);
    expect((await second.json()).data.status).toBe("already_unsubscribed");
  });

  test("reports an address that was never subscribed as nothing to do", async ({ page }) => {
    const token = await issueToken(`never-e2e-${Date.now()}@example.test`);
    await page.goto(`/en/unsubscribe?token=${encodeURIComponent(token)}`);
    await page.getByTestId("unsubscribe-confirm").click();

    // Not an error: the visitor wanted off the list and is not on it.
    await expect(page.getByTestId("unsubscribe-status-not_found")).toBeVisible({
      timeout: 20_000,
    });
  });

  test("rejects a tampered token with its own explanation", async ({ page }) => {
    const token = await issueToken(`tamper-e2e-${Date.now()}@example.test`);
    const [payload, signature] = token.split(".");
    // Flip one character of the signature: the payload is intact, the signature
    // is not, which is the case a naive `includes()` check would miss.
    const broken = `${payload}.${signature!.slice(0, -2)}${signature!.endsWith("AA") ? "BB" : "AA"}`;

    await page.goto(`/en/unsubscribe?token=${encodeURIComponent(broken)}`);
    await expect(page.getByTestId("unsubscribe-invalid")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("unsubscribe-form")).toHaveCount(0);
  });

  test("explains an expired link instead of failing silently", async ({ page }) => {
    const { createHmac } = await import("node:crypto");
    // 181 days old: one day past the 180-day maximum.
    const issuedAt = Math.floor(Date.now() / 1000) - 181 * 24 * 60 * 60;
    const payload = `old-e2e-${Date.now()}@example.test|e2e|${issuedAt}`;
    const encoded = Buffer.from(payload, "utf8").toString("base64url");
    const signature = createHmac("sha256", SECRET).update(payload, "utf8").digest("base64url");

    await page.goto(
      `/es-MX/unsubscribe?token=${encodeURIComponent(`${encoded}.${signature}`)}`,
    );
    // The Spanish route proves the localized copy is wired, not only the state.
    await expect(page.getByTestId("unsubscribe-expired")).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("unsubscribe-expired")).toContainText(/caducado/i);
  });

  test("is not indexable", async ({ page }) => {
    const token = await issueToken(`robots-e2e-${Date.now()}@example.test`);
    const response = await page.request.get(`/en/unsubscribe?token=${encodeURIComponent(token)}`);
    expect(response.status()).toBe(200);
    const html = await response.text();
    expect(html).toMatch(/<meta[^>]+name="robots"[^>]+content="noindex/);
  });
});
