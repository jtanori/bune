import { test, expect } from "@playwright/test";
import { waitForStreamedContent } from "./helpers/streaming";

test.describe("Storefront Purchasing Journey & Cart Drawer E2E", () => {
  test("navigates landing page, views rich PDP, adds to cart (opening drawer), and visits cart", async ({
    page,
  }) => {
    // 1. Visit Rich Landing Page
    await page.goto("/en");
    await expect(page).toHaveTitle(/Commerce/i);

    // Dismiss cookie banner if visible
    const acceptCookies = page.getByTestId("cookie-accept-all");
    if (await acceptCookies.isVisible()) {
      await acceptCookies.click();
    }

    // 2. Open known seeded product
    await page.goto("/en/products/minimalist-wool-hoodie");
    await waitForStreamedContent(page);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toContainText("Minimalist Wool Hoodie");

    // 3. Click Add to Cart and verify Slide-Over Cart Drawer opens
    const addToCartBtn = page.getByTestId("add-to-cart-button");
    await expect(addToCartBtn).toBeVisible();
    await addToCartBtn.click();

    const cartDrawer = page.getByTestId("cart-drawer");
    await expect(cartDrawer).toBeVisible({ timeout: 10000 });
    await expect(cartDrawer).toContainText("Minimalist Wool Hoodie");

    // 4. Navigate to full Cart page and verify checkout link
    await page.goto("/en/cart");
    const checkoutLink = page.locator('a[href*="/checkout"]').first();
    await expect(checkoutLink).toBeVisible();
  });

  test("renders public institutional & legal pages and submits contact form", async ({ page }) => {
    for (const route of [
      "/en/catalog",
      "/en/about",
      "/en/faq",
      "/en/terms",
      "/en/privacy",
      "/en/cookies",
      "/en/shipping",
    ]) {
      await page.goto(route);
      await waitForStreamedContent(page);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator("h1")).toBeVisible();
    }

    // Contact form submission
    await page.goto("/en/contact");
    await page.fill('input[name="name"]', "Ada Lovelace");
    await page.fill('input[name="email"]', "ada@example.com");
    await page.fill('input[name="subject"]', "Architecture Question");
    await page.fill('textarea[name="message"]', "Testing the Mailpit contact form integration.");
    await page.click('button[type="submit"]');

    await expect(page.getByTestId("contact-success")).toBeVisible({ timeout: 10000 });
  });
});
