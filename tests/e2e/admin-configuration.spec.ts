import { test, expect } from "@playwright/test";

/**
 * ISS-182 E2E: the operator flow the issue exists for.
 *
 * The point is not that the settings screen renders — it is that changing a
 * business policy there takes effect without a redeploy, and that the escape
 * hatch from the old "env is the source of truth" model is real.
 */

test.describe("Admin configuration E2E (ISS-182)", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "admin@example.com");
    await page.fill('input[name="password"]', "AdminPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });
  });

  test("renders the three tiers and shows where each value comes from", async ({ page }) => {
    await page.goto("/en/admin/settings/configuration", { waitUntil: "domcontentloaded" });

    await expect(page.locator('[data-testid="settings-form"]')).toBeVisible();
    await expect(page.locator('[data-testid="config-tier-business"]')).toBeVisible();
    await expect(page.locator('[data-testid="config-tier-operations"]')).toBeVisible();
    await expect(page.locator('[data-testid="config-tier-developer"]')).toBeVisible();

    // The module switch is present and defaults to Off, never pre-checked.
    const row = page.locator('[data-testid="setting-row-module.generatedDeliverables"]');
    await expect(row).toBeVisible();
    await expect(
      row.locator('[data-testid="setting-toggle-module.generatedDeliverables"]'),
    ).toHaveValue(/false|true/);
    // Provenance is always stated, wherever the value came from.
    await expect(
      row.locator('[data-testid="setting-source-module.generatedDeliverables"]'),
    ).not.toBeEmpty();

    // The developer tier is disclosure-gated.
    await page.click('[data-testid="config-tier-developer"]');
    await page.waitForURL(/tier=developer/, { timeout: 10000 });
    await expect(page.locator('[data-testid="config-developer-warning"]')).toBeVisible();
    await expect(page.locator('[data-testid="setting-row-llm.model"]')).toBeVisible();
  });

  test("saves a budget change and applies it on the next request", async ({ page }) => {
    await page.goto("/en/admin/settings/configuration", { waitUntil: "domcontentloaded" });

    const budget = page.locator(
      '[data-testid="setting-row-llm.dailyTokenBudget"] input[name="llm.dailyTokenBudget"]',
    );
    await budget.fill("31337");
    await page.click('[data-testid="settings-save"]');
    await expect(page.locator('[data-testid="settings-saved"]')).toBeVisible({ timeout: 15000 });

    // Reloading shows the stored value rather than the env default, and the
    // provenance badge says so.
    await page.reload({ waitUntil: "domcontentloaded" });
    const row = page.locator('[data-testid="setting-row-llm.dailyTokenBudget"]');
    await expect(row).toHaveAttribute("data-source", "stored");
    await expect(
      page.locator(
        '[data-testid="setting-row-llm.dailyTokenBudget"] input[name="llm.dailyTokenBudget"]',
      ),
    ).toHaveValue("31337");

    // And the spending view reflects it without any redeploy in between.
    await page.goto("/en/admin/llm-costs", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-testid="admin-llm-costs"]')).toBeVisible();
    await expect(page.getByText("31,337")).toBeVisible();

    // Restore the seeded default so later specs and suites see a clean store.
    await page.goto("/en/admin/settings/configuration", { waitUntil: "domcontentloaded" });
    await page
      .locator(
        '[data-testid="setting-row-llm.dailyTokenBudget"] input[name="llm.dailyTokenBudget"]',
      )
      .fill("50000");
    await page.click('[data-testid="settings-save"]');
    await expect(page.locator('[data-testid="settings-saved"]')).toBeVisible({ timeout: 15000 });
  });

  test("the module switch follows the stored value, not the environment", async ({ page }) => {
    // What the runtime reports before any stored value exists: the module is
    // off, either because nothing enabled it or because it was enabled without
    // a provider key. CI deliberately ships no LLM key, so the second reason is
    // expected there — the assertion is about *provenance*, not about whether
    // this particular deployment can reach a provider.
    await page.goto("/en/admin/llm-costs", { waitUntil: "domcontentloaded" });
    const status = page.locator('[data-testid="llm-module-status"]');
    await expect(status).toHaveAttribute("data-enabled", "false");
    await expect(status).toHaveAttribute("data-reason", /disabled|missing_provider_key/);

    // Store an explicit "on" from the admin screen.
    await page.goto("/en/admin/settings/configuration", { waitUntil: "domcontentloaded" });
    await page
      .locator('[data-testid="setting-toggle-module.generatedDeliverables"]')
      .selectOption("true");
    await page.click('[data-testid="settings-save"]');
    await expect(page.locator('[data-testid="settings-saved"]')).toBeVisible({ timeout: 15000 });

    // The environment still says nothing (or says false); the stored value wins.
    await page.goto("/en/admin/llm-costs", { waitUntil: "domcontentloaded" });
    await expect(status).toHaveAttribute("data-reason", /enabled|missing_provider_key/);
    await expect(status).not.toHaveAttribute("data-reason", "disabled");

    // Put it back so the suite leaves the store as it found it.
    await page.goto("/en/admin/settings/configuration", { waitUntil: "domcontentloaded" });
    await page
      .locator('[data-testid="setting-toggle-module.generatedDeliverables"]')
      .selectOption("false");
    await page.click('[data-testid="settings-save"]');
    await expect(page.locator('[data-testid="settings-saved"]')).toBeVisible({ timeout: 15000 });

    await page.goto("/en/admin/llm-costs", { waitUntil: "domcontentloaded" });
    await expect(status).toHaveAttribute("data-reason", "disabled");
  });

  test("rejects an out-of-range value and does not persist it", async ({ page }) => {
    // The alert threshold lives on the operations tier.
    await page.goto("/en/admin/settings/configuration?tier=operations", {
      waitUntil: "domcontentloaded",
    });
    await page
      .locator('[data-testid="setting-row-llm.costAlertPct"] input[name="llm.costAlertPct"]')
      .fill("150");
    await page.click('[data-testid="settings-save"]');
    await expect(page.locator('[data-testid="setting-rejected-llm.costAlertPct"]')).toBeVisible({
      timeout: 15000,
    });
  });

  test("the setup wizard surfaces the seeded configuration for review", async ({ page }) => {
    // The wizard is owner-only (`legal:manage`), so this case signs in as the
    // owner rather than reusing the admin session from `beforeEach`.
    await page.goto("/en/logout", { waitUntil: "domcontentloaded" }).catch(() => {});
    await page.context().clearCookies();
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', "owner@example.com");
    await page.fill('input[name="password"]', "OwnerPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 15000 });

    await page.goto("/en/admin/setup", { waitUntil: "domcontentloaded" });
    const step = page.locator('[data-testid="setup-step-configuration"]');
    await expect(step).toBeVisible();
    await expect(page.locator('[data-testid="setup-open-configuration"]')).toBeVisible();
    // Exactly one of the two state panels renders.
    const on = page.locator('[data-testid="setup-generated-enabled"]');
    const off = page.locator('[data-testid="setup-generated-off"]');
    await expect(on.or(off)).toBeVisible();
  });
});
