import { test, expect, type Page } from "@playwright/test";
import postgres from "postgres";
import { SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD } from "./helpers/accounts";

const DB_URL =
  process.env.E2E_DATABASE_URL ?? "postgres://commerce:commerce@localhost:5434/commerce_bune_test";

async function login(page: Page): Promise<void> {
  await page.goto("/en/login", { waitUntil: "load" });
  await page.fill('input[name="email"]', SEEDED_ADMIN_EMAIL);
  await page.fill('input[name="password"]', SEEDED_ADMIN_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 30000 });
}

async function gotoImportPage(page: Page): Promise<void> {
  await page.goto("/en/admin/products/import", { waitUntil: "load" });
  await page.waitForLoadState("networkidle");
}

test.describe("admin product import storage fallback (GH-213b)", () => {
  test("falls back to multipart when storage returns 503 for <= 4 MB files", async ({ page }) => {
    const stamp = Date.now();
    const slug = `import-fallback-small-${stamp}`;
    const sku = `FB-SMALL-${stamp}`;

    await login(page);
    await page.route("**/api/v1/admin/products/import/upload", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "storage_unavailable",
            message: "Object storage is temporarily unavailable",
          },
        }),
      }),
    );

    await gotoImportPage(page);

    const csv = [
      "slug,title,sku,variantName,price,currency,stock",
      `${slug},Fallback Small Product,${sku},One,29.00,USD,3`,
    ].join("\n");
    await page.setInputFiles('[data-testid="catalog-import-file"]', {
      name: "small.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });

    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByTestId("catalog-import-fallback-warning")).toBeVisible();
    await expect(page.getByTestId("catalog-import-preview")).toBeVisible();

    await page.getByRole("button", { name: "Import products" }).click();
    await expect(
      page.getByText("Created 1 · Updated 0 · Deactivated 0 · Stock changes 0"),
    ).toBeVisible();

    const sql = postgres(DB_URL, { max: 1, prepare: false, connect_timeout: 10 });
    try {
      const [product] = await sql`
        select p.slug, v.sku from products p
        join product_variants v on v.product_id = p.id
        where p.slug = ${slug}
      `;
      expect(product).toMatchObject({ slug, sku });
      await sql`delete from products where slug = ${slug}`;
    } finally {
      await sql.end({ timeout: 2 });
    }
  });

  test("refuses multipart fallback and shows storage error for > 4 MB files", async ({ page }) => {
    const stamp = Date.now();
    const slug = `import-fallback-large-${stamp}`;
    const sku = `FB-LARGE-${stamp}`;

    await login(page);
    await page.route("**/api/v1/admin/products/import/upload", (route) =>
      route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: {
            code: "storage_unavailable",
            message: "Object storage is temporarily unavailable",
          },
        }),
      }),
    );

    let importApiCalled = false;
    await page.route("**/api/v1/admin/products/import?*", (route) => {
      importApiCalled = true;
      return route.continue();
    });

    await gotoImportPage(page);

    // > 4_000_000 bytes CSV (padded description)
    const pad = "x".repeat(4_100_000);
    const largeCsv = `slug,title,description,sku,variantName,price\n${slug},Too Big,${pad},${sku},One,10.00\n`;
    await page.setInputFiles('[data-testid="catalog-import-file"]', {
      name: "large.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(largeCsv),
    });

    await page.getByRole("button", { name: "Preview" }).click();
    await expect(
      page.getByText(
        "Object storage is unavailable. Files up to 4 MB can fall back automatically; larger files require storage to be online.",
      ),
    ).toBeVisible();
    await expect(page.getByTestId("catalog-import-preview")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Import products" })).toBeDisabled();
    expect(importApiCalled).toBe(false);
  });

  test("falls back to multipart when object preview returns 503 for <= 4 MB files", async ({
    page,
  }) => {
    const stamp = Date.now();
    const slug = `import-preview-503-${stamp}`;
    const sku = `FB-PREV-503-${stamp}`;

    await login(page);
    await page.route("**/api/v1/admin/products/import?mode=preview", async (route) => {
      const contentType = route.request().headers()["content-type"] ?? "";
      if (contentType.includes("application/json")) {
        await route.fulfill({
          status: 503,
          contentType: "application/json",
          body: JSON.stringify({
            error: {
              code: "storage_unavailable",
              message: "Object storage is temporarily unavailable",
            },
          }),
        });
        return;
      }
      await route.continue();
    });

    await gotoImportPage(page);

    const csv = [
      "slug,title,sku,variantName,price,currency,stock",
      `${slug},Preview 503 Fallback,${sku},One,19.00,USD,2`,
    ].join("\n");
    await page.setInputFiles('[data-testid="catalog-import-file"]', {
      name: "small-preview-503.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });

    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByTestId("catalog-import-fallback-warning")).toBeVisible();
    await expect(page.getByTestId("catalog-import-preview")).toBeVisible();

    await page.getByRole("button", { name: "Import products" }).click();
    await expect(
      page.getByText("Created 1 · Updated 0 · Deactivated 0 · Stock changes 0"),
    ).toBeVisible();

    const sql = postgres(DB_URL, { max: 1, prepare: false, connect_timeout: 10 });
    try {
      const [product] = await sql`
        select p.slug, v.sku from products p
        join product_variants v on v.product_id = p.id
        where p.slug = ${slug}
      `;
      expect(product).toMatchObject({ slug, sku });
      await sql`delete from products where slug = ${slug}`;
    } finally {
      await sql.end({ timeout: 2 });
    }
  });
});
