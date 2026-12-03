import { test, expect } from "@playwright/test";

test.describe("Theming override (THEME_PACKS active)", () => {
  test.skip(!process.env.THEME_PACKS, "requires THEME_PACKS=<pack> at server start");

  test("renders the registered hero slot override", async ({ page }) => {
    await page.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-slot="hero"]')).toBeVisible();
  });
});
