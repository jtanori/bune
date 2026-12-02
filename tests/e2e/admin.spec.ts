import { test, expect } from "@playwright/test";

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
});
