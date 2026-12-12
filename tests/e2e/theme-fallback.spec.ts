import { test, expect } from "@playwright/test";

test.describe("Theming fallback and Bune deployment", () => {
  if (process.env.THEME_PACKS?.trim() !== "none") {
    test("the Bune slot and pinned preset are the defaults", async ({ page }) => {
      await page.goto("/es-MX");
      await expect(page.locator("html")).toHaveAttribute("data-theme", "bune-retail");
      await expect(page.locator('[data-slot="hero"] h1')).toBeVisible();
    });
    return;
  }
  test("renders the default hero, not a slot override", async ({ page }) => {
    await page.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "minimal-mono");
    await expect(page.locator("h1")).toBeVisible();
    await expect(page.locator('[data-slot="hero"]')).toHaveCount(0);
  });
});
