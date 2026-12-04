import { test, expect } from "@playwright/test";

const PROMPT_IDS = [
  "seo-meta-description",
  "short-ad-copy",
  "long-form-description",
  "email-announcement",
  "bullet-features",
] as const;

/**
 * ISS-116 (PRMPT-AC-01) + ISS-117 (DASH-P1-AC-01/03): the product edit screen
 * exposes a Prompts tab rendering the 5 deterministic drafts with
 * copy-to-clipboard and download; collaborators are denied the catalog screens.
 */
test.describe("Admin product edit — Prompts tab E2E", () => {
  test("renders 5 drafts and supports copy + download", async ({ page, context }) => {
    // 1. Log in as admin
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "admin@example.com");
    await page.fill('input[name="password"]', "AdminPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });

    // 2. Open the products list and enter the first product's edit screen
    await page.goto("/en/admin/products", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="products-filter"]')).toBeVisible();
    await page.locator('[data-testid="edit-product-link"]').first().click();
    await page.waitForURL(/\/en\/admin\/products\/[^/]+\/edit/);

    // 3. Switch to the Prompts tab
    await page.locator('[data-testid="edit-tab-prompts"]').click();
    await expect(page.locator('[data-testid="prompts-panel"]')).toBeVisible();

    // 4. Exactly the 5 known drafts, each with a textarea + action buttons
    await expect(page.locator('[data-testid^="prompt-text-"]')).toHaveCount(5);
    for (const id of PROMPT_IDS) {
      const text = page.locator(`[data-testid="prompt-text-${id}"]`);
      await expect(text).toBeVisible();
      // Drafts are generated from product data — never empty.
      expect((await text.inputValue()).trim().length).toBeGreaterThan(20);
      await expect(page.locator(`[data-testid="copy-prompt-${id}"]`)).toBeVisible();
      await expect(page.locator(`[data-testid="download-prompt-${id}"]`)).toBeVisible();
    }

    // 5. Copy-to-clipboard lands the draft on the clipboard
    await context.grantPermissions(["clipboard-read", "clipboard-write"], {
      origin: new URL(page.url()).origin,
    });
    const firstId = PROMPT_IDS[0];
    const draftText = await page.locator(`[data-testid="prompt-text-${firstId}"]`).inputValue();
    await page.locator(`[data-testid="copy-prompt-${firstId}"]`).click();
    await expect(page.locator(`[data-testid="copy-prompt-${firstId}"]`)).toHaveText("Copied!");
    const clipboard = await page.evaluate(() => navigator.clipboard.readText());
    expect(clipboard).toBe(draftText);

    // 6. Download produces <prompt-id>.txt
    const downloadId = PROMPT_IDS[2];
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: 10000 }),
      page.locator(`[data-testid="download-prompt-${downloadId}"]`).click(),
    ]);
    expect(download.suggestedFilename()).toBe(`${downloadId}.txt`);
  });

  test("denies collaborators the product edit screens", async ({ page }) => {
    // 1. Log in as collaborator. NOTE: only admins are redirected to /admin on
    // login (auth.ts) — collaborators land on the storefront home, so wait for
    // the login page to disappear rather than for /admin.
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "collaborator@example.com");
    await page.fill('input[name="password"]', "CollaboratorPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 15000 });

    // 2. The products list redirects back to the admin dashboard
    await page.goto("/en/admin/products", { waitUntil: "domcontentloaded" });
    await page.waitForURL((url) => url.pathname === "/en/admin", { timeout: 10000 });
    await expect(page.locator('[data-testid="collaborator-dashboard"]')).toBeVisible();
    await expect(page.locator('[data-testid="products-filter"]')).toHaveCount(0);
  });
});
