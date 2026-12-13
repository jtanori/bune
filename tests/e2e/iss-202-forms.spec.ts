import { test, expect } from "@playwright/test";
import postgres from "postgres";
import { randomUUID } from "node:crypto";

async function login(page: import("@playwright/test").Page, email: string, password: string) {
  await page.goto("/en/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => !url.pathname.endsWith("/login"));
}

test("registration retains required fields and password validation", async ({ page }) => {
  await page.goto("/en/register");
  await expect(page.locator('[data-surface="auth"]')).toBeVisible();
  const email = page.locator('input[name="email"]');
  const password = page.locator('input[name="password"]');
  await expect(email).toHaveAttribute("required", "");
  await expect(password).toHaveAttribute("minlength", "8");
  await email.fill("test@example.com");
  await password.fill("short");
  await expect(password).toHaveJSProperty("validity.tooShort", true);
});

test("setup remains owner-only and renders its disclaimer", async ({ page }) => {
  await login(page, "owner@example.com", "OwnerPassword123!");
  await page.goto("/en/admin/setup");
  await expect(page.getByTestId("setup-wizard")).toBeVisible();
  await expect(page.getByTestId("setup-step-disclaimer")).toBeVisible();
  await page.context().clearCookies();
  await login(page, "admin@example.com", "AdminPassword123!");
  const response = await page.goto("/en/admin/setup");
  expect(response?.status()).toBe(404);
  await expect(page.getByTestId("setup-wizard")).toHaveCount(0);
});

test("admin creates a product with extended fields", async ({ page }) => {
  const sql = postgres(
    process.env.E2E_DATABASE_URL ??
      "postgres://commerce:commerce@localhost:5434/commerce_bune_test",
  );
  const suffix = randomUUID();
  const slug = `e2e-create-${suffix}`;
  try {
    await login(page, "admin@example.com", "AdminPassword123!");
    await page.goto("/en/admin/products/new");
    await page.locator('[name="productTitle"]').fill("Browser product");
    await page.locator('[name="productSlug"]').fill(slug);
    await page.locator('[name="productSku"]').fill(`E2E-${suffix}`);
    await page.locator('[name="productType"]').selectOption("digital");
    await page.locator('[name="productAttributes"]').fill('{"format":"pdf"}');
    await page.locator('[name="metadata"]').fill('{"featured":true}');
    await page.locator('[name="images"]').fill('[{"url":"https://example.com/e2e.jpg"}]');
    await page
      .locator('[name="options"]')
      .fill('[{"name":"Size","type":"select","values":[{"value":"Small"}]}]');
    await page
      .locator("form")
      .filter({ has: page.locator('[name="productTitle"]') })
      .locator('button[type="submit"]')
      .click();
    await page.waitForURL(/\/admin\/products\/[^/]+\/edit\?success=created/);
    const rows =
      await sql`select id, product_type, attributes, metadata from products where slug = ${slug}`;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      product_type: "digital",
      attributes: { format: "pdf" },
      metadata: { featured: true },
    });
    const images = await sql`select url from product_images where product_id = ${rows[0]!.id}`;
    const options =
      await sql`select name, type from product_options where product_id = ${rows[0]!.id}`;
    expect(images[0]?.url).toBe("https://example.com/e2e.jpg");
    expect(options[0]).toMatchObject({ name: "Size", type: "select" });
  } finally {
    await sql`delete from products where slug = ${slug}`;
    await sql.end();
  }
});
