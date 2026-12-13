import { expect, test, type Page } from "@playwright/test";

async function addHoodieToCart(page: Page) {
  await page.goto("/en/products/minimalist-wool-hoodie", { waitUntil: "domcontentloaded" });
  await expect(page.locator("h1")).toContainText("Minimalist Wool Hoodie");

  // Add to cart and wait for the server action before navigating
  const addToCartButton = page.locator('button[type="submit"]').first();
  await expect(addToCartButton).toBeVisible();
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.status() < 400),
    addToCartButton.click(),
  ]);
}

async function fillCheckoutForm(page: Page) {
  await page.fill('input[name="email"]', "e2e-buyer@example.com");
  await page.fill('input[name="fullName"]', "E2E Buyer");
  await page.fill('input[name="line1"]', "1 Test Street");
  await page.fill('input[name="city"]', "Testville");
  await page.fill('input[name="state"]', "CA");
  await page.fill('input[name="postalCode"]', "90210");
  await page.fill('input[name="country"]', "US");
}

test.describe("Checkout payment states (ISS-105 client half)", () => {
  test("renders the translated payment_failed banner and keeps the form retryable", async ({
    page,
  }) => {
    await addHoodieToCart(page);
    await page.goto("/en/checkout?payment=payment_failed", { waitUntil: "domcontentloaded" });

    const banner = page.getByTestId("payment-error");
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute("data-code", "payment_failed");
    await expect(banner).toContainText("start the payment");
    // A definitive failure keeps the cart intact: the buyer can retry checkout.
    await expect(page.locator('button[type="submit"]')).toBeVisible();
  });

  test("renders the translated payment_pending banner", async ({ page }) => {
    await addHoodieToCart(page);
    await page.goto("/en/checkout?payment=payment_pending", { waitUntil: "domcontentloaded" });

    const banner = page.getByTestId("payment-error");
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute("data-code", "payment_pending");
    await expect(banner).toContainText("confirm the payment yet");
  });

  test("ignores payment params outside the allowlist", async ({ page }) => {
    await addHoodieToCart(page);
    await page.goto("/en/checkout?payment=bogus", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("payment-error")).toHaveCount(0);
  });

  test("unconfigured checkout lands on confirmation with the not-configured notice", async ({
    page,
  }) => {
    await addHoodieToCart(page);
    await page.goto("/en/checkout", { waitUntil: "domcontentloaded" });
    await fillCheckoutForm(page);

    await page.check('input[name="acceptTerms"]');
    await page.check('input[name="acceptPrivacy"]');

    await Promise.all([
      page.waitForURL(/\/orders\/ORD-/, { timeout: 20000 }),
      page.locator('button[type="submit"]').click(),
    ]);

    // The deterministic no-provider flow (CI runs without provider credentials):
    // the order is recorded, the cart cleared, and the buyer told online payment
    // is not configured instead of a silent success.
    expect(page.url()).toContain("payment=payment_not_configured");
    await expect(page.getByTestId("payment-notice")).toContainText(
      "Online payment is not configured",
    );
  });
});
