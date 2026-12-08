import { test, expect } from "@playwright/test";

/**
 * The sessions list is a plain GET form: the URL is the only source of truth for
 * which filter is applied. A `<select defaultValue>` is uncontrolled, so without
 * a key the browser keeps its own selection across a same-page navigation — the
 * bar shows a filter that is no longer applied, and pressing Filter silently
 * reapplies it.
 */
test.describe("sessions filter follows the URL", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "owner@example.com");
    await page.fill('input[name="password"]', "OwnerPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });
  });

  /** The table renders one inline status select per row; only one is a filter. */
  const statusFilter = (page: import("@playwright/test").Page) =>
    page.locator('[data-slot="admin-filter-bar"] select[name="status"]');

  test("clearing the filter also clears the select", async ({ page }) => {
    await page.goto("/en/admin/sessions?status=confirmed", { waitUntil: "domcontentloaded" });
    await expect(statusFilter(page)).toHaveValue("confirmed");

    await Promise.all([
      page.waitForURL((url) => !url.search.includes("status"), { timeout: 15000 }),
      page.locator('[data-slot="admin-filter-bar"] a', { hasText: /clear/i }).first().click(),
    ]);

    // The table now shows every session, so the control must not still claim a
    // status filter is applied.
    await expect(statusFilter(page)).toHaveValue("");
  });

  test("submitting after a clear does not resurrect the old filter", async ({ page }) => {
    await page.goto("/en/admin/sessions?status=confirmed", { waitUntil: "domcontentloaded" });
    await Promise.all([
      page.waitForURL((url) => !url.search.includes("status"), { timeout: 15000 }),
      page.locator('[data-slot="admin-filter-bar"] a', { hasText: /clear/i }).first().click(),
    ]);

    await page.getByRole("button", { name: /filter/i }).click();
    await page.waitForURL((url) => url.search.includes("collaborator"), { timeout: 15000 });

    expect(new URL(page.url()).searchParams.get("status")).toBe("");
  });
});
