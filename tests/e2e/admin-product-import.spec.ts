import { test, expect, type Page } from "@playwright/test";
import postgres from "postgres";
import { SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD } from "./helpers/accounts";

const DB_URL =
  process.env.DATABASE_URL ?? "postgres://commerce:commerce@localhost:5433/commerce";

async function login(page: Page): Promise<void> {
  await page.goto("/en/login", { waitUntil: "domcontentloaded" });
  await page.fill('input[name="email"]', SEEDED_ADMIN_EMAIL);
  await page.fill('input[name="password"]', SEEDED_ADMIN_PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL((url) => !url.pathname.endsWith("/login"), { timeout: 30000 });
}

test.describe("admin product import (ISS-213)", () => {
  test("previews and imports a CSV catalog", async ({ page }) => {
    const stamp = Date.now();
    const slug = `import-e2e-${stamp}`;
    const sku = `E2E-${stamp}`;
    await login(page);
    await page.goto("/en/admin/products/import", { waitUntil: "domcontentloaded" });

    const csv = [
      "slug,title,sku,variantName,price,currency,stock",
      `${slug},E2E Product,${sku},Small,49.00,USD,5`,
    ].join("\n");
    await page.setInputFiles('[data-testid="catalog-import-file"]', {
      name: "catalog.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });

    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByTestId("catalog-import-preview")).toBeVisible();
    await expect(page.getByText("Preview: 1 products, 1 variants, 0 issues")).toBeVisible();

    await page.getByRole("button", { name: "Import products" }).click();
    await expect(page.getByText("Imported 1 products and 1 variants.")).toBeVisible();

    const sql = postgres(DB_URL, { max: 1, prepare: false, connect_timeout: 10 });
    try {
      const [product] = await sql`
        select p.slug, v.sku, i.available_stock
        from products p
        join product_variants v on v.product_id = p.id
        join inventory_levels i on i.variant_id = v.id
        where p.slug = ${slug}
      `;
      expect(product).toMatchObject({ slug, sku, available_stock: 5 });
      await sql`delete from products where slug = ${slug}`;
    } finally {
      await sql.end({ timeout: 2 });
    }
  });
});
