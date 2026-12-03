import { test, expect } from "@playwright/test";

test.describe("Theming fallback (no pack active)", () => {
  test("renders the default hero, not a slot override", async ({ page }) => {
    await page.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator('[data-slot="hero"]')).toHaveCount(0);
  });
});
