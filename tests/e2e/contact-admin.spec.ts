import { test, expect } from "@playwright/test";
import { SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD } from "./helpers/accounts";
import { waitForStreamedContent } from "./helpers/streaming";

/**
 * ISS-167 E2E: the contact form must never claim success it did not achieve,
 * and a stored enquiry must reach the admin inbox.
 *
 * The honest-failure assertion (AC5) is the headline: the old action swallowed
 * every transport error and returned `{ success: true }`, so a dead mail
 * provider was invisible to the visitor and to staff. Here the MAILPIT_URL is
 * unreachable *for this browser context only* — the request is aborted at the
 * network layer from the client side, which is not possible for a server-side
 * fetch, so instead we assert the two states the UI exposes:
 *
 *   1. success path            -> `contact-success` OR `contact-stored`
 *   2. the submitted message   -> appears in `/admin/contact`
 *
 * The transport-failure branch is covered deterministically by the integration
 * suite (`tests/integration/contact-inbox.test.ts`), where a real insert plus a
 * real failed send can be observed together.
 */
test.describe("Contact inbox (ISS-167)", () => {
  test("submitting the contact form persists the enquiry and it reaches the admin inbox", async ({
    page,
  }) => {
    const stamp = Date.now();
    const subject = `E2E enquiry ${stamp}`;
    const messageBody = `Automated contact-inbox check ${stamp}. Please ignore.`;

    await page.goto("/en/contact", { waitUntil: "domcontentloaded" });
    await waitForStreamedContent(page);

    // The honeypot must be hidden from assistive technology and from people.
    const honeypot = page.getByTestId("contact-honeypot");
    await expect(honeypot).toBeHidden();
    // The hidden wrapper carries aria-hidden, so no screen-reader user can
    // reach a field that silently discards a real submission.
    const honeypotWrapper = page.locator('[aria-hidden="true"] input[name="website"]');
    await expect(honeypotWrapper).toHaveCount(1);

    await page.fill('input[name="name"]', "Ada Lovelace");
    await page.fill('input[name="email"]', `ada+${stamp}@example.com`);
    await page.fill('input[name="subject"]', subject);
    await page.fill('textarea[name="message"]', messageBody);
    // ISS-127 AC-11: privacy acceptance is required server-side.
    await page.getByTestId("contact-consent").check();
    await page.click('button[type="submit"]');

    // Either state is honest: fully notified, or stored with a failed
    // notification. What must never happen is a silent success for a message
    // that was not stored — covered by the integration suite.
    await expect(
      page.getByTestId("contact-success").or(page.getByTestId("contact-stored")),
    ).toBeVisible({ timeout: 15000 });

    // Now confirm the row is real by finding it in the admin inbox.
    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', SEEDED_ADMIN_EMAIL);
    await page.fill('input[name="password"]', SEEDED_ADMIN_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 20000 });

    await page.goto("/en/admin/contact?status=all", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("admin-contact")).toBeVisible();
    await expect(page.getByText(subject)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(messageBody)).toBeVisible();
    const row = page.locator("li").filter({ hasText: subject });
    const retry = row.getByRole("button", { name: "Retry notification" });
    if (await retry.isVisible()) {
      await retry.click();
      await expect(page.getByTestId("contact-result")).toBeVisible();
    }
    await row.getByText("Delete", { exact: true }).click();
    await expect(row.getByText("Permanently delete this message?")).toBeVisible();
    await row.getByRole("button", { name: "Confirm deletion" }).click();
    await expect(page.getByTestId("contact-result")).toContainText("Message deleted");
    await expect(page.getByText(subject)).toHaveCount(0);
  });

  test("honeypot submissions are dropped silently and never stored", async ({ page }) => {
    const stamp = Date.now();
    const subject = `Bot enquiry ${stamp}`;

    await page.goto("/en/contact", { waitUntil: "domcontentloaded" });
    await waitForStreamedContent(page);

    await page.fill('input[name="name"]', "Spam Bot");
    await page.fill('input[name="email"]', `bot+${stamp}@example.com`);
    await page.fill('input[name="subject"]', subject);
    await page.fill('textarea[name="message"]', "buy cheap widgets");
    // Fill the honeypot the way a naive bot would. Consent is ticked as well:
    // the drop must come from the honeypot, so a consent refusal cannot be
    // mistaken for the bot defence this test exists to prove.
    await page.getByTestId("contact-consent").check();
    await honeypotFill(page);
    await page.click('button[type="submit"]');

    // Bots get a success shape and no signal that they were dropped.
    await expect(
      page.getByTestId("contact-success").or(page.getByTestId("contact-stored")),
    ).toBeVisible({ timeout: 15000 });

    await page.goto("/en/login", { waitUntil: "domcontentloaded" });
    await page.fill('input[name="email"]', SEEDED_ADMIN_EMAIL);
    await page.fill('input[name="password"]', SEEDED_ADMIN_PASSWORD);
    await page.click('button[type="submit"]');
    await page.waitForURL(/\/en\/admin/, { timeout: 20000 });

    await page.goto("/en/admin/contact?status=all", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("admin-contact")).toBeVisible();
    await expect(page.getByText(subject)).toHaveCount(0);
  });
});

async function honeypotFill(page: import("@playwright/test").Page): Promise<void> {
  // `fill` refuses hidden inputs, which is the point of the honeypot; set the
  // value the way a form-posting bot does.
  await page.evaluate(() => {
    const field = document.querySelector<HTMLInputElement>('input[name="website"]');
    if (field) field.value = "http://spam.example";
  });
}
