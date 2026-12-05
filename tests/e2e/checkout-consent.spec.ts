import { test, expect } from "@playwright/test";

test("checkout rejects missing consent even after browser validation is bypassed", async ({
  page,
}) => {
  await page.goto("/en/products/minimalist-wool-hoodie");
  await Promise.all([
    page.waitForResponse(
      (response) => response.request().method() === "POST" && response.status() < 400,
    ),
    page.locator('button[type="submit"]').first().click(),
  ]);
  await page.goto("/en/checkout");
  const terms = page.locator('input[name="acceptTerms"]');
  const privacy = page.locator('input[name="acceptPrivacy"]');
  await expect(terms).not.toBeChecked();
  await expect(privacy).not.toBeChecked();
  await expect(
    page.getByTestId("checkout-legal-consent").locator('a[href="/en/privacy"]'),
  ).toBeVisible();
  const form = page.locator("form").filter({ has: terms });
  await form.evaluate((element) => {
    (element as HTMLFormElement).noValidate = true;
  });
  await Promise.all([
    page.waitForURL(/consent=consent_required/),
    form.locator('button[type="submit"]').click(),
  ]);
  await expect(page.getByTestId("consent-error")).toBeVisible();
  await expect(page.getByTestId("checkout-legal-consent")).toBeVisible();
  const response = await page.request.post("/api/v1/checkout", { data: {} });
  expect(response.status()).toBe(422);
  expect(await response.json()).toMatchObject({ error: { code: "consent_required" } });
});
