import { test, expect } from "@playwright/test";
import { waitForStreamedContent } from "./helpers/streaming";

test.describe("Storefront Purchasing Journey & Cart Drawer E2E", () => {
  test("navigates landing page, views rich PDP, adds to cart (opening drawer), and visits cart", async ({
    page,
  }) => {
    // 1. Visit Rich Landing Page
    await page.goto("/en");
    await expect(page).toHaveTitle(/Bune\.mx/i);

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
    await page.setViewportSize({ width: 320, height: 568 });
    await expect(page.getByRole("spinbutton", { name: /Update quantity/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Remove", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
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

  for (const theme of ["minimal-mono", "bune-retail"] as const) {
    for (const width of [390, 768, 1024, 1280]) {
      test(`fits the ${theme} cookie at ${width}px without horizontal overflow`, async ({
        page,
        baseURL,
      }) => {
        // The header action cluster (search, locale, cart, account, menu) used to
        // widen the document once the desktop nav appeared at 768 px, and the cart
        // label plus the full sign-in button overflowed at 390 px. Both are visible
        // as horizontal scrolling, so assert the document width itself. Each theme
        // cookie is measured separately. Gate 6b repeats these checks with the
        // deployment pin off, so both sets of font metrics still run.
        await page.setViewportSize({ width, height: 844 });
        await page
          .context()
          .addCookies([
            { name: "commerce_theme", value: theme, url: baseURL ?? "http://localhost:3000" },
          ]);
        for (const path of ["/es-MX", "/es-MX/catalog"]) {
          await page.goto(path, { waitUntil: "domcontentloaded" });
          await waitForStreamedContent(page);
          const pinned =
            !process.env.THEME_PACKS?.trim() || process.env.THEME_PACKS === "bune-retail";
          await expect(page.locator("html")).toHaveAttribute(
            "data-theme",
            pinned ? "bune-retail" : theme,
          );
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          if (overflow > 0) {
            const offenders = await page.evaluate(() => {
              const viewport = document.documentElement.clientWidth;
              return [...document.querySelectorAll("body *")]
                .map((element) => ({ element, rect: element.getBoundingClientRect() }))
                .filter(({ rect }) => rect.right > viewport + 0.5 && rect.width > 0)
                .slice(0, 5)
                .map(
                  ({ element, rect }) =>
                    `${element.tagName.toLowerCase()}.${String(element.className)
                      .split(" ")
                      .slice(0, 3)
                      .join(".")} right=${Math.round(rect.right)}`,
                );
            });
            expect(
              overflow,
              `${theme} ${path} overflows at ${width}px: ${offenders.join(" | ")}`,
            ).toBeLessThanOrEqual(0);
          }
        }
      });
    }
  }
});
