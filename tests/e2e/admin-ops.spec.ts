import { test, expect } from "@playwright/test";

const OPS_ROUTES = [
  "/en/admin/sessions",
  "/en/admin/customers",
  "/en/admin/jobs",
  "/en/admin/deliverables",
  "/en/admin/newsletter",
  // ISS-157 spending view; capability-gated on jobs:manage like the queue.
  "/en/admin/llm-costs",
] as const;

/**
 * ISS-117 Phases 2–3 E2E: the admin ops screens render for an authenticated
 * admin, and every one of them denies collaborators (redirect back to the
 * operational dashboard) — the DASH-P23-AC-04 revenue-opacity guarantee at
 * the routing level.
 */
test.describe("Admin ops screens E2E (ISS-117 P2/P3)", () => {
  test("admin sees sessions, customers, jobs, deliverables, newsletter", async ({ page }) => {
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "admin@example.com");
    await page.fill('input[name="password"]', "AdminPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });

    // Sessions (DASH-P2-AC-01)
    await page.goto("/en/admin/sessions", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="admin-sessions"]')).toBeVisible();
    await expect(page.locator('[data-testid="sessions-filter"]')).toBeVisible();
    await expect(page.locator('[data-testid="sessions-tab-upcoming"]')).toBeVisible();
    await expect(page.locator('[data-testid="sessions-tab-past"]')).toBeVisible();

    // Customers (DASH-P2-AC-02)
    await page.goto("/en/admin/customers", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="admin-customers"]')).toBeVisible();
    await expect(page.locator('[data-testid="customers-filter"]')).toBeVisible();
    // The seeded customer must be findable.
    await page.fill('input[name="q"]', "customer@example.com");
    await page.click('[data-testid="customers-filter"] button[type="submit"]');
    await expect(page.locator('[data-testid="customer-detail-link"]').first()).toBeVisible();

    // Jobs (DASH-P3-AC-01)
    await page.goto("/en/admin/jobs", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="admin-jobs"]')).toBeVisible();

    // Deliverables (DASH-P3-AC-02)
    await page.goto("/en/admin/deliverables", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="admin-deliverables"]')).toBeVisible();

    // LLM spend (ISS-157): windows, budget bar and caps must render.
    await page.goto("/en/admin/llm-costs", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="admin-llm-costs"]')).toBeVisible();
    await expect(page.locator('[data-testid="llm-spend-windows"]')).toBeVisible();
    await expect(page.locator('[data-testid="llm-budget-bar"]')).toBeVisible();
    await expect(page.getByRole("heading", { name: "LLM Costs" })).toBeVisible();

    // Newsletter (DASH-P3-AC-03)
    await page.goto("/en/admin/newsletter", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="admin-newsletter"]')).toBeVisible();
    const exportHref = await page
      .locator('[data-testid="newsletter-export-link"]')
      .getAttribute("href");
    expect(exportHref).toContain("/en/admin/newsletter/export");
  });

  test("the LLM costs page redirects anonymous visitors to login", async ({ page }) => {
    await page.goto("/en/admin/llm-costs", { waitUntil: "domcontentloaded" });
    await page.waitForURL(/\/en\/login/, { timeout: 10000 });
  });

  test("collaborators are denied every ops screen", async ({ page }) => {
    // Collaborator login lands on the storefront home (only admins go to /admin).
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "collaborator@example.com");
    await page.fill('input[name="password"]', "CollaboratorPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 15000 });

    for (const route of OPS_ROUTES) {
      await page.goto(route, { waitUntil: "domcontentloaded" });
      await page.waitForURL((url) => url.pathname === "/en/admin", { timeout: 10000 });
      await expect(page.locator('[data-testid="collaborator-dashboard"]')).toBeVisible();
    }
  });
});
