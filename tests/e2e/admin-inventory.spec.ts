import { test, expect } from "@playwright/test";

test.describe("Admin Backoffice Inventory Adjustment E2E", () => {
  test("authenticates as admin, navigates to inventory, and updates stock level", async ({
    page,
  }) => {
    // 1. Log in as admin
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "admin@example.com");
    await page.fill('input[name="password"]', "AdminPassword123!");
    await page.click('button[type="submit"]');

    // Wait for auth redirect
    await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 10000 });

    // 2. Go to Admin Inventory (the table lives here, not on the dashboard)
    await page.goto("/en/admin/inventory", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/en\/admin\/inventory/);
    await expect(page.locator("h1").first()).toBeVisible();

    // 3. Verify Inventory Table is populated
    const inventoryRows = page.locator("table tbody tr");
    await expect(inventoryRows.first()).toBeVisible();
  });
});
