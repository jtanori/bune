import { test, expect, type Page } from "@playwright/test";
import {
  SEEDED_ADMIN_EMAIL,
  SEEDED_ADMIN_PASSWORD,
  SEEDED_COLLABORATOR_EMAIL,
  SEEDED_COLLABORATOR_PASSWORD,
  SEEDED_OWNER_EMAIL,
  SEEDED_OWNER_PASSWORD,
} from "./helpers/accounts";

async function login(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/en/login", { waitUntil: "domcontentloaded" });
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="password"]', password);
  await page.click('button[type="submit"]');
  // Staff land on /en/admin; collaborators land on the storefront. Wait for
  // the login page to disappear, then let each test choose its destination.
  await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 30000 });
}

const groupIds = (page: Page) =>
  page
    .locator('#admin-sidebar [data-slot="admin-nav-group"]')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute("data-group-id")));

test.describe("admin sidebar hierarchy (ISS-215)", () => {
  test("admin sees the ordered groups and a live active state", async ({ page }) => {
    await login(page, SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD);
    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });

    expect(await groupIds(page)).toEqual([
      "overview",
      "catalog",
      "sales",
      "customers",
      "operations",
      "account",
    ]);
    await expect(page.getByTestId("nav-products")).toBeVisible();
    await expect(page.getByTestId("nav-sessions")).toBeVisible();
    await expect(page.getByTestId("nav-my-sessions")).toBeVisible();

    // The catalog screen is marked, and the dashboard is not also current.
    await page.goto("/en/admin/products", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("nav-products")).toHaveAttribute("aria-current", "page");

    // Longest match: + New Product wins on the create route.
    await page.goto("/en/admin/products/new", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("nav-new-product")).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("nav-products")).not.toHaveAttribute("aria-current", "page");
  });

  test("active state follows client-side navigation", async ({ page }) => {
    await login(page, SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD);
    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });

    await page.getByTestId("nav-products").click();
    await page.waitForURL("**/en/admin/products");
    await expect(page.getByTestId("nav-products")).toHaveAttribute("aria-current", "page");
  });

  test("operations is collapsed unless one of its children is active", async ({ page }) => {
    await login(page, SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD);
    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });
    const operations = page.getByTestId("nav-group-operations");
    expect(await operations.evaluate((element) => element.hasAttribute("open"))).toBe(false);

    await page.goto("/en/admin/jobs", { waitUntil: "domcontentloaded" });
    expect(await operations.evaluate((element) => element.hasAttribute("open"))).toBe(true);
  });

  test("collaborator sees only overview, sales, and account", async ({ page }) => {
    await login(page, SEEDED_COLLABORATOR_EMAIL, SEEDED_COLLABORATOR_PASSWORD);
    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });

    expect(await groupIds(page)).toEqual(["overview", "sales", "account"]);
    await expect(page.getByTestId("nav-my-sessions")).toBeVisible();
    await expect(page.getByTestId("nav-my-calendar")).toBeVisible();
    await expect(page.getByTestId("nav-products")).toHaveCount(0);
    await expect(page.getByTestId("nav-sessions")).toHaveCount(0);
    await expect(page.getByTestId("nav-group-catalog")).toHaveCount(0);
  });

  test("owner sees the owner secondary group and the admin groups", async ({ page }) => {
    await login(page, SEEDED_OWNER_EMAIL, SEEDED_OWNER_PASSWORD);
    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("nav-legal")).toBeVisible();
    await expect(page.getByTestId("nav-compliance")).toBeVisible();
    await expect(page.getByTestId("nav-group-overview")).toBeVisible();
  });

  test("mobile rail keeps the same groups and test ids", async ({ page }) => {
    await login(page, SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD);
    await page.setViewportSize({ width: 800, height: 900 });
    await page.goto("/en/admin", { waitUntil: "domcontentloaded" });

    await expect(page.getByTestId("nav-products-rail")).toBeVisible();
    await expect(page.getByTestId("nav-group-catalog-rail")).toBeVisible();
    await expect(page.getByTestId("nav-products")).toBeHidden();
    await expect(page.getByTestId("nav-group-sales-rail")).toBeVisible();
  });
});
