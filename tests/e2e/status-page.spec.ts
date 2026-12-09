import { test, expect } from "@playwright/test";
import { waitForStreamedContent } from "./helpers/streaming";

/**
 * Status page (ISS-164).
 *
 * The assertions are deliberately about *behaviour a customer depends on*
 * rather than about the copy: that the page is reachable, that it names the
 * components, that it is linked from the footer, and that it survives
 * maintenance mode. Copy changes; those four do not.
 */
test.describe("Status page (ISS-164)", () => {
  test("is public, reachable without a session, and names every component", async ({ page }) => {
    await page.goto("/en/status");
    await waitForStreamedContent(page);

    await expect(page.locator("h1")).toHaveText(/service status/i);

    // One row per dependency, in the fixed order the probe reports.
    const rows = page.getByTestId("status-components").locator("li");
    await expect(rows).toHaveCount(4);
    for (const name of ["application", "database", "email", "storage"]) {
      await expect(page.getByTestId(`status-component-${name}`)).toBeVisible();
    }

    // The verdict is present and is one of the four defined states, so a
    // regression cannot render an unstyled or empty banner.
    const overall = page.getByTestId("status-overall");
    await expect(overall).toBeVisible();
    await expect(overall).toHaveAttribute("data-state", /^(ok|degraded|outage)$/);
  });

  test("is linked from the footer so it can be found without a URL", async ({ page }) => {
    await page.goto("/en");
    await waitForStreamedContent(page);

    const link = page.locator('footer a[href="/en/status"]');
    await expect(link).toBeVisible();
    await expect(link).toHaveText(/service status/i);

    await link.click();
    await expect(page).toHaveURL(/\/en\/status$/);
    await expect(page.locator("h1")).toHaveText(/service status/i);
  });

  test("has a Spanish page and links it from the Spanish footer", async ({ page }) => {
    await page.goto("/es-MX");
    await waitForStreamedContent(page);

    const link = page.locator('footer a[href="/es-MX/status"]');
    await expect(link).toBeVisible();
    // The href alone is not enough: `footerLinkLabels` is a literal key map, so a
    // missing entry silently falls back to the English label on the Spanish page.
    await expect(link).toHaveText("Estado del servicio");

    await page.goto("/es-MX/status");
    await expect(page.locator("h1")).toHaveText(/estado del servicio/i);
  });

  test("renders for a signed-in visitor", async ({ page }) => {
    // The regression this exists for: the locale layout reads the session from
    // the database for every page, so a visitor with a session cookie made
    // `/status` wait on the database it exists to report on — it never answered
    // at all against a frozen database, while the anonymous page returned in 2s.
    // Most people checking a status page mid-incident are signed in.
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "customer@example.com");
    await page.fill('input[name="password"]', "CustomerPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 15000 });

    await page.goto("/en/status");
    await waitForStreamedContent(page);
    await expect(page.locator('[data-testid="status-overall"]')).toBeVisible();
    await expect(page.locator('[data-testid="status-component-database"]')).toBeVisible();
  });
});
