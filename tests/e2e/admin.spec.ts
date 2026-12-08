import { test, expect } from "@playwright/test";
import { SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD } from "./helpers/accounts";

test.describe("Admin Backoffice E2E", () => {
  test("allows admin to log in and view inventory dashboard", async ({ page }) => {
    // 1. Log in as admin
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "admin@example.com");
    await page.fill('input[name="password"]', "AdminPassword123!");
    await page.click('button[type="submit"]');

    // 2. Login redirects admins to /admin — wait for it rather than racing it
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });
    await expect(page.locator("body")).toBeVisible();
  });

  test("density control applies compact mode and persists it across reloads", async ({ page }) => {
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', SEEDED_ADMIN_EMAIL);
    await page.fill('input[name="password"]', SEEDED_ADMIN_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });

    const densitySwitch = page.getByTestId("density-switch");
    const compact = densitySwitch.locator('[data-density-option="compact"]');
    await expect(compact).toBeVisible();
    await compact.click();

    await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
    await expect(densitySwitch).toHaveAttribute("data-density", "compact");
    await expect(compact).toHaveAttribute("aria-pressed", "true");
    expect(
      (await page.context().cookies()).some(
        (cookie) => cookie.name === "commerce_theme_density" && cookie.value === "compact",
      ),
    ).toBe(true);

    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.locator("html")).toHaveAttribute("data-density", "compact");
    await expect(densitySwitch).toHaveAttribute("data-density", "compact");
    await expect(compact).toHaveAttribute("aria-pressed", "true");
  });
});
