import { test, expect } from "@playwright/test";
import { waitForStreamedContent } from "./helpers/streaming";

test.describe("streamed-content assertion readiness", () => {
  test("waits for a staged React segment to be removed", async ({ page }) => {
    await page.setContent('<main><h1>Catalog</h1></main><div hidden id="S:0"></div>');
    await page.evaluate(() => {
      requestAnimationFrame(() => document.getElementById("S:0")?.remove());
    });
    await waitForStreamedContent(page);
    await expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
    await expect(page.locator("h1")).toHaveCount(1);
  });

  test("does not hide persistent duplicate headings or JSON-LD", async ({ page }) => {
    await page.setContent(`
      <main><h1>Catalog</h1><script id="product-json-ld" type="application/ld+json">{}</script></main>
      <div hidden><h1>Catalog</h1><script id="product-json-ld" type="application/ld+json">{}</script></div>
    `);
    await waitForStreamedContent(page);
    // Negative control: ordinary hidden duplicates remain in scope and fail
    // exactly the same uniqueness assertions used by the storefront specs.
    await expect(expect(page.locator("h1")).toHaveCount(1, { timeout: 100 })).rejects.toThrow();
    await expect(
      expect(page.locator("#product-json-ld")).toHaveCount(1, { timeout: 100 }),
    ).rejects.toThrow();
  });
});
