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

test.describe("admin product import (ISS-213)", () => {
  test("previews and imports a CSV catalog", async ({ page }) => {
    const stamp = Date.now();
    const slug = `import-e2e-${stamp}`;
    const sku = `E2E-${stamp}`;
    await login(page);
    await gotoImportPage(page);

    const csv = [
      "slug,title,sku,variantName,price,currency,stock",
      `${slug},E2E Product,${sku},Small,49.00,USD,5`,
    ].join("\n");
    await page.setInputFiles('[data-testid="catalog-import-file"]', {
      name: "catalog.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });

    const uploadIntentPromise = page.waitForResponse(
      (res) =>
        res.url().includes("/api/v1/admin/products/import/upload") &&
        res.request().method() === "POST",
    );
    const previewReqPromise = page.waitForRequest(
      (req) =>
        req.url().includes("/api/v1/admin/products/import?mode=preview") && req.method() === "POST",
    );

    await page.getByRole("button", { name: "Preview" }).click();
    const uploadIntentRes = await uploadIntentPromise;
    expect(uploadIntentRes.status()).toBe(200);
    const { data: intent } = (await uploadIntentRes.json()) as {
      data: { objectKey: string };
    };
    const previewReq = await previewReqPromise;
    expect(previewReq.headers()["content-type"]).toContain("application/json");
    expect(previewReq.postDataJSON()).toEqual({ objectKey: intent.objectKey });

    await expect(page.getByTestId("catalog-import-preview")).toBeVisible();
    await expect(page.getByText("Preview: 1 products, 1 variants, 0 issues")).toBeVisible();

    const commitReqPromise = page.waitForRequest(
      (req) =>
        req.url().includes("/api/v1/admin/products/import?mode=commit") && req.method() === "POST",
    );
    await page.getByRole("button", { name: "Import products" }).click();
    const commitReq = await commitReqPromise;
    expect(commitReq.headers()["content-type"]).toContain("application/json");
    expect(commitReq.postDataJSON()).toMatchObject({
      objectKey: intent.objectKey,
      confirm: true,
    });

    await expect(
      page.getByText("Created 1 · Updated 0 · Deactivated 0 · Stock changes 0"),
    ).toBeVisible();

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

  test("requires confirmation before deactivating an omitted variant", async ({ page }) => {
    const stamp = Date.now();
    const slug = `import-e2e-upsert-${stamp}`;
    const keepSku = `E2E-UP-KEEP-${stamp}`;
    const dropSku = `E2E-UP-DROP-${stamp}`;

    const setup = postgres(DB_URL, { max: 1, prepare: false, connect_timeout: 10 });
    try {
      const [product] = await setup`
        insert into products (title, slug)
        values (${`E2E Upsert ${stamp}`}, ${slug})
        returning id
      `;
      const [keep] = await setup`
        insert into product_variants (product_id, sku, name, price_in_cents, currency)
        values (${product!.id}, ${keepSku}, 'Keep', 1000, 'USD')
        returning id
      `;
      const [drop] = await setup`
        insert into product_variants (product_id, sku, name, price_in_cents, currency)
        values (${product!.id}, ${dropSku}, 'Drop', 1000, 'USD')
        returning id
      `;
      await setup`
        insert into inventory_levels (variant_id, total_stock, reserved_stock, available_stock)
        values (${keep!.id}, 5, 0, 5), (${drop!.id}, 5, 0, 5)
      `;
    } finally {
      await setup.end({ timeout: 2 });
    }

    await login(page);
    await gotoImportPage(page);

    const csv = [
      "slug,title,sku,variantName,price,currency",
      `${slug},E2E Upsert Updated,${keepSku},Keep,10.00,USD`,
    ].join("\n");
    await page.setInputFiles('[data-testid="catalog-import-file"]', {
      name: "catalog.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });

    await page.getByRole("button", { name: "Preview" }).click();
    await expect(page.getByTestId("catalog-import-deactivations")).toBeVisible();
    await expect(page.getByTestId("catalog-import-actions")).toContainText("Deactivate: 1");

    const importButton = page.getByRole("button", { name: "Import products" });
    await expect(importButton).toBeDisabled();
    await page.getByLabel("I understand these variants will be deactivated.").check();
    await expect(importButton).toBeEnabled();
    await importButton.click();

    await expect(
      page.getByText("Created 0 · Updated 1 · Deactivated 1 · Stock changes 0"),
    ).toBeVisible();

    const verify = postgres(DB_URL, { max: 1, prepare: false, connect_timeout: 10 });
    try {
      const [dropped] = await verify`
        select is_active from product_variants where sku = ${dropSku}
      `;
      expect(dropped).toMatchObject({ is_active: false });
      await verify`delete from products where slug = ${slug}`;
    } finally {
      await verify.end({ timeout: 2 });
    }
  });
});
