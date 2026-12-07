import { test, expect } from "@playwright/test";

/**
 * ISS-216: the admin shell must keep showing the owner that setup is unfinished.
 *
 * The surface migration dropped the old `data-incomplete` marker, so the reminder
 * silently disappeared — and nothing failed, because no test asserted it. These
 * tests assert the *presentation* contract only: the layout decides the state,
 * the shell renders it. They cannot force a failed setup read from outside the
 * server, so that state is covered by `tests/unit/surfaces/setup-nav-badge.test.ts`.
 *
 * The badge deliberately has no test id of its own. It lives inside the link, so
 * the already-registered `nav-setup` id scopes it and there is one locator for
 * both the destination and its status.
 */
const badgeIn = (page: import("@playwright/test").Page) =>
  page.getByTestId("nav-setup").locator('[data-slot="admin-nav-badge"]');

test.describe("admin setup reminder (ISS-216)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "owner@example.com");
    await page.fill('input[name="password"]', "OwnerPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });
  });

  test("the owner sees a labelled setup badge, not a bare dot", async ({ page }) => {
    const badge = badgeIn(page);

    // A colour-only or dot-only marker is not accessible; the badge must carry
    // readable text as well as a machine-readable state.
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText(/\S/);

    const state = await badge.getAttribute("data-state");
    expect(["incomplete", "unknown"]).toContain(state);
  });

  test("the setup badge never claims completion when setup is unfinished", async ({ page }) => {
    // The seeded database has an owner but has not accepted the disclaimer, so
    // setup is genuinely incomplete. A "complete" render here is the regression.
    await expect(badgeIn(page)).toHaveAttribute("data-state", "incomplete");
    await expect(badgeIn(page)).not.toHaveText(/^Complete$/);
  });

  test("keeps the original data-incomplete marker on the setup link", async ({ page }) => {
    // ISS-131/SETUP-AC-01 promised `data-incomplete` on `nav-setup`; ISS-216
    // restores it as a projection of the badge rather than a second source of
    // truth, so it is present exactly while setup is unfinished.
    await expect(page.getByTestId("nav-setup")).toHaveAttribute("data-incomplete", "true");
  });

  test("the setup link still navigates and stays owner-only", async ({ page }) => {
    const link = page.getByTestId("nav-setup");
    await expect(link).toHaveAttribute("href", "/en/admin/setup");
    await link.click();
    await page.waitForURL(/\/en\/admin\/setup/, { timeout: 15000 });
    await expect(page.locator("body")).toBeVisible();
  });

  test("a non-owner never sees the setup entry at all", async ({ page }) => {
    await page.context().clearCookies();
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "admin@example.com");
    await page.fill('input[name="password"]', "AdminPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });

    // The badge is presentation data, but the link it decorates is still gated
    // by the layout's `legal:manage` check — the shell must not leak it.
    await expect(page.getByTestId("nav-setup")).toHaveCount(0);
    await expect(page.locator('[data-slot="admin-nav-badge"]')).toHaveCount(0);
  });
});
