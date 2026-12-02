import { test, expect } from "@playwright/test";

test.describe("Authentication E2E", () => {
  test("allows customer to log in and redirects appropriately", async ({ page }) => {
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });

    await page.fill('input[name="email"]', "customer@example.com");
    await page.fill('input[name="password"]', "CustomerPassword123!");
    await page.click('button[type="submit"]');

    // Should redirect away from /login
    await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 10000 });
    expect(page.url()).not.toContain("/login");
  });

  test("rejects unauthorized access to admin dashboard", async ({ page }) => {
    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });
    // Unauthenticated user should be redirected to login
    await page.waitForURL((url) => url.pathname.includes("/login"), { timeout: 10000 });
    expect(page.url()).toContain("/login");
  });
});
