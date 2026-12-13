import { test, expect } from "@playwright/test";

test.describe("Full Checkout & Order Confirmation E2E", () => {
  test("completes end-to-end checkout and lands on order confirmation", async ({ page }) => {
    await page.goto("/en/products/minimalist-wool-hoodie", { waitUntil: "domcontentloaded" });
    await expect(page.locator("h1")).toContainText("Minimalist Wool Hoodie");

    // Add to cart and wait for the server action before navigating
    const addToCartButton = page.locator('button[type="submit"]').first();
    await expect(addToCartButton).toBeVisible();
    await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST" && r.status() < 400),
      addToCartButton.click(),
    ]);

    await page.goto("/en/cart", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText("Minimalist Wool Hoodie");

    const checkoutLink = page.locator('a[href*="/checkout"]').first();
    await expect(checkoutLink).toBeVisible();
    await checkoutLink.click();
    await page.waitForURL(/\/en\/checkout/);

    // The store must never fill in a demonstration buyer's email or address.
    for (const label of [
      "Email Address",
      "Full Name",
      "Street Address",
      "City",
      "State / Province",
      "Postal Code",
      "Country",
    ]) {
      const field = page.getByLabel(label, { exact: true });
      await expect(field).toHaveValue("");
      await expect(field).toHaveJSProperty("required", true);
    }
    await page.setViewportSize({ width: 320, height: 568 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
    await page.setViewportSize({ width: 1280, height: 720 });

    // Required fields must be filled or native validation blocks submission
    await page.fill('input[name="email"]', "e2e-buyer@example.com");
    await page.fill('input[name="fullName"]', "E2E Buyer");
    await page.fill('input[name="line1"]', "1 Test Street");
    await page.fill('input[name="city"]', "Testville");
    await page.fill('input[name="state"]', "CA");
    await page.fill('input[name="postalCode"]', "90210");
    await page.fill('input[name="country"]', "US");

    await page.check('input[name="acceptTerms"]');
    await page.check('input[name="acceptPrivacy"]');

    await Promise.all([
      page.waitForURL(/\/orders\/ORD-/, { timeout: 20000 }),
      page.locator('button[type="submit"]').click(),
    ]);
    expect(page.url()).toMatch(/\/orders\/ORD-/);
    await expect(page.locator("body")).toContainText(/Order/i);
  });
});
