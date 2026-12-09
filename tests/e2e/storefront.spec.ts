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
    await expect(cartDrawer).toHaveAttribute("open", "");
    await expect(cartDrawer).toHaveAttribute("aria-modal", "true");
    await expect(cartDrawer).toContainText("Minimalist Wool Hoodie");
    const closeDrawer = cartDrawer.getByRole("button", { name: "Close cart", exact: true });
    await expect(closeDrawer).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(cartDrawer).not.toBeAttached();
    await expect(addToCartBtn).toBeFocused();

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
    // ISS-127: the privacy acceptance is required server-side, so the browser's
    // required attribute is not what this proves — tick it, and the submission
    // below is still subject to the server check.
    await page.getByTestId("contact-consent").check();
    await page.click('button[type="submit"]');

    // ISS-167 made the contact banner honest: `contact-success` means the
    // notification actually left the box, and a *stored* message whose send
    // failed renders `contact-stored` instead. Before ISS-167 this spec passed
    // because the old code returned an unconditional success banner even when
    // nothing was delivered — the assertion was pinning the bug.
    //
    // Which of the two appears depends on whether the transport can deliver,
    // which is an environment property, not a behaviour to guess at. Assert the
    // property that must hold either way: the visitor's message was recorded,
    // and the UI said so truthfully.
    const success = page.getByTestId("contact-success");
    const stored = page.getByTestId("contact-stored");
    await expect(success.or(stored)).toBeVisible({ timeout: 10000 });
  });

  test("shows the localized recovery link for an unknown storefront route", async ({ page }) => {
    await page.goto("/en/products/this-product-does-not-exist");
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to Home" })).toBeVisible();
  });
});
