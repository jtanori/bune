import { test, expect } from "@playwright/test";
import postgres from "postgres";
import { randomUUID } from "node:crypto";
import { waitForStreamedContent } from "./helpers/streaming";
import { SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD } from "./helpers/accounts";
import { assertLocalTestDatabase } from "./helpers/db-target";

/**
 * No-redeploy visibility (ISS-190 / #176, SR-AC-09).
 *
 * A top offer created through the admin surface must be visible on the home
 * strip, on catalog page 1, and on its own PDP immediately — no rebuild, no
 * restart, no cache warmer. That is the observable consequence of the measured
 * rendering mode: all three browsing routes are request-time
 * (`export const dynamic = "force-dynamic"`), so there is no build-time snapshot
 * to go stale and nothing for `revalidate` to invalidate.
 *
 * The server is already running when this test starts (Playwright's webServer),
 * which is the whole point: it is never restarted mid-test.
 */

const PREFIX = "e2e-noredeploy-";

async function login(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/en/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.endsWith("/login"));
}

test.describe("Admin-created products are visible without a redeploy", () => {
  test("a product created in the admin appears on home, catalog page 1 and its PDP", async ({
    page,
    baseURL,
  }) => {
    expect(["localhost", "127.0.0.1", "[::1]"]).toContain(new URL(baseURL!).hostname);
    const suffix = randomUUID().slice(0, 8);
    const slug = `${PREFIX}${suffix}`;
    const title = `No Redeploy ${suffix}`;
    const databaseUrl = assertLocalTestDatabase("product-visibility-no-redeploy.spec.ts");
    const sql = postgres(databaseUrl, { max: 2, onnotice: () => {} });

    try {
      // Provenance before anything is written. Playwright's `reuseExistingServer`
      // can attach to an app someone else started, and that app may be pointed at
      // another database — in which case the product would be committed where
      // this spec's cleanup can never reach it. `/api/ready` deliberately reports
      // only connectivity (exposing a host/database fingerprint on a public
      // endpoint is a disclosure of its own), so identity is established the way
      // an operator would: the app's own seed account must exist in the database
      // this spec writes to. Disable reuse (CI does) or start the documented
      // local server when this fails.
      const seeded = await sql`
        select 1 as ok from users where email = ${SEEDED_ADMIN_EMAIL} limit 1`;
      expect(
        seeded.length,
        "the app under test and this spec's SQL client must share one database",
      ).toBe(1);

      await login(page, SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD);
      await page.goto("/en/admin/products/new");
      await page.locator('[name="productTitle"]').fill(title);
      await page.locator('[name="productSlug"]').fill(slug);
      await page.locator('[name="productSku"]').fill(`E2E-${suffix}`);
      await page.locator('[name="productType"]').selectOption("physical");
      await page.locator('[name="productCurrency"]').selectOption("MXN");
      await page
        .locator("form")
        .filter({ has: page.locator('[name="productTitle"]') })
        .locator('button[type="submit"]')
        .click();
      await page.waitForURL(/\/admin\/products\/[^/]+\/edit\?success=created/);

      // 1. The grid is now savings-first. Give the new product a qualifying
      //    comparison through the admin editor rather than relying on recency.
      await page.getByLabel("Compare-at price (cents)").fill("102999");
      await page.getByTestId("save-product").click();
      await page.waitForURL(/\/edit\?success=saved/);
      await page.goto("/en", { waitUntil: "domcontentloaded" });
      await waitForStreamedContent(page);
      const first = page.getByTestId("featured-grid").locator('[data-slot="product-card"]').first();
      await expect(first).toBeVisible();
      await expect(first).toHaveAttribute("href", `/en/products/${slug}`);
      await expect(first.getByTestId("sale-badge")).toBeVisible();

      // 2. Catalog page 1: newest-first, no query needed.
      await page.goto("/en/catalog", { waitUntil: "domcontentloaded" });
      await waitForStreamedContent(page);
      const onCatalog = page.locator(`a[href*="/products/${slug}"]`);
      await expect(onCatalog.first()).toBeVisible();
      await expect(page.getByTestId("catalog-pagination")).toBeVisible();
      const range = page.getByTestId("catalog-range");
      await expect(range).toContainText("Showing 1\u2013");

      // 3. The product's own page renders, no rebuild involved.
      const response = await page.goto(`/en/products/${slug}`, { waitUntil: "domcontentloaded" });
      expect(response?.status()).toBe(200);
      await waitForStreamedContent(page);
      await expect(page.locator("h1")).toContainText(title);

      // 4. It is genuinely live, not a cached page that happens to agree: a
      //    title change is visible on the next request to the same server.
      const renamed = `${title} Renamed`;
      await sql`update products set title = ${renamed}, updated_at = now() where slug = ${slug}`;
      await page.goto(`/en/products/${slug}`, { waitUntil: "domcontentloaded" });
      await waitForStreamedContent(page);
      await expect(page.locator("h1")).toContainText(renamed);
    } finally {
      await sql`delete from products where slug = ${slug}`;
      await sql.end();
    }
  });
});
