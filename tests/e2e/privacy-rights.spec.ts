import { test, expect } from "@playwright/test";
import { SEEDED_CUSTOMER_EMAIL, SEEDED_CUSTOMER_PASSWORD } from "./helpers/accounts";

test.describe("Privacy rights E2E", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', SEEDED_CUSTOMER_EMAIL);
    await page.fill('input[name="password"]', SEEDED_CUSTOMER_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 10000 });
    await page.goto("/en/account?tab=security", { waitUntil: "domcontentloaded" });
    // Recover a request left behind by a previously interrupted run.
    const cancel = page
      .getByTestId("account-deletion")
      .getByRole("button", { name: /cancel deletion request/i });
    if (await cancel.isVisible().catch(() => false)) {
      await cancel.click();
      await page.waitForURL(/deletionCancelled=1/, { timeout: 10000 });
    }
  });

  test("shows the email and deletion panels", async ({ page }) => {
    await expect(page.getByTestId("account-email")).toBeVisible();
    await expect(page.getByTestId("account-email-status")).toBeVisible();
    await expect(page.getByTestId("account-deletion")).toBeVisible();
  });

  test("requests and cancels account deletion during the grace period", async ({ page }) => {
    const deletion = page.getByTestId("account-deletion");
    await deletion.locator('input[name="password"]').fill(SEEDED_CUSTOMER_PASSWORD);
    await deletion.locator('input[name="confirmation"]').fill("DELETE");
    await deletion.getByRole("button", { name: /request account deletion/i }).click();

    await page.waitForURL(/deletionRequested=1/, { timeout: 10000 });
    await expect(page.getByTestId("account-deletion-notice")).toBeVisible();
    await expect(
      page.getByTestId("account-deletion").getByRole("button", {
        name: /cancel deletion request/i,
      }),
    ).toBeVisible();

    await page
      .getByTestId("account-deletion")
      .getByRole("button", { name: /cancel deletion request/i })
      .click();
    await page.waitForURL(/deletionCancelled=1/, { timeout: 10000 });
    await expect(page.getByTestId("account-deletion-notice")).toContainText(/cancelled/i);
    await expect(
      page.getByTestId("account-deletion").locator('input[name="confirmation"]'),
    ).toBeVisible();
  });
});
