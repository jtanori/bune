import { waitForStreamedContent } from "./helpers/streaming";
import { test, expect } from "@playwright/test";
import { inArray } from "drizzle-orm";
import { db, sql } from "../../src/infrastructure/db/client";
import { products, orders } from "../../src/infrastructure/db/schema";

const prefix = `ac02-browser-${Date.now()}`;
let productIds: string[] = [];
let orderIds: string[] = [];
test.beforeAll(async () => {
  const catalog = await db
    .insert(products)
    .values(
      Array.from({ length: 27 }, (_, n) => ({
        title: `${prefix}-product-${n}`,
        slug: `${prefix}-${n}`,
        productType: "digital",
        createdAt: new Date(Date.UTC(2098, 0, 1, 0, n)),
      })),
    )
    .returning();
  productIds = catalog.map((p) => p.id);
  const placed = await db
    .insert(orders)
    .values(
      Array.from({ length: 27 }, (_, n) => ({
        orderNumber: `${prefix}-order-${n}`,
        guestEmail: `${prefix}@example.com`,
        status: "paid",
        currency: "USD",
        subtotalInCents: 100,
        totalInCents: 100,
        createdAt: new Date(Date.UTC(2098, 0, 1, 0, n)),
      })),
    )
    .returning();
  orderIds = placed.map((o) => o.id);
});
test.afterAll(async () => {
  if (orderIds.length) await db.delete(orders).where(inArray(orders.id, orderIds));
  if (productIds.length) await db.delete(products).where(inArray(products.id, productIds));
});
test.beforeEach(async ({ page }) => {
  await page.goto("/en/login");
  await page.fill('input[name="email"]', "admin@example.com");
  await page.fill('input[name="password"]', "AdminPassword123!");
  await page.click('button[type="submit"]');
  await page.waitForURL(/\/en\/admin/);
});

test("products and orders page real filtered rows; a changed filter resets the page", async ({
  page,
}) => {
  for (const [route, query] of [
    ["products", `q=${prefix}&type=digital&archived=0`],
    ["orders", `q=${prefix}&status=paid`],
  ]) {
    await page.goto(`/en/admin/${route}?${query}`);
    // React can still hold a duplicate streamed copy of this list in a hidden
    // `S:` container just after load; clicking then trips strict mode on two
    // identical footers. Wait for the hand-off (helpers/streaming.ts).
    await waitForStreamedContent(page);
    const table = page.locator('[data-slot="admin-data-table"]');
    await expect(table.locator("tbody tr")).toHaveCount(25);
    await page.locator('[data-testid="pagination-page"] a[rel="next"]').click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === `/en/admin/${route}` &&
        url.searchParams.get("page") === "2" &&
        [...new URLSearchParams(query)].every(
          ([key, value]) => url.searchParams.get(key) === value,
        ),
    );
    await expect(table.locator("tbody tr")).toHaveCount(2);
    await expect(page.locator('a[rel="next"]')).toHaveCount(0);
    await page.locator('input[name="q"]').fill(`${prefix}-absent`);
    await page.locator('[data-slot="admin-filter-bar"] button[type="submit"]').click();
    await expect(page).not.toHaveURL(/page=2/);
    await expect(table).toHaveAttribute("data-state", "empty");
    await expect(table.locator('[data-slot="empty-state"]')).toBeVisible();
  }
});

test("pending list query streams the loading contract on page/filter navigation", async ({
  page,
}) => {
  const nextRequests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      url.pathname === "/en/admin/products" &&
      url.searchParams.get("q") === prefix &&
      url.searchParams.get("page") === "2"
    )
      nextRequests.push(request.url());
  });
  await page.goto(`/en/admin/products?q=${prefix}`);
  await waitForStreamedContent(page);
  await page.waitForLoadState("networkidle");
  expect(nextRequests).toHaveLength(0); // route-owned pager explicitly disables prefetch
  const connection = await sql.reserve();
  try {
    await connection`begin`;
    await connection`lock table products in access exclusive mode`;
    await page.locator('[data-testid="pagination-page"] a[rel="next"]').click();
    await expect(page.locator('[data-state="loading"]')).toBeVisible();
    await expect(page.locator('[aria-busy="true"]')).toBeVisible();
    expect(nextRequests.length).toBeGreaterThan(0);
  } finally {
    await connection`rollback`;
    connection.release();
  }
  await waitForStreamedContent(page);
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("page") === "2" && url.searchParams.get("q") === prefix,
  );
  await expect(page.locator('[data-slot="admin-data-table"] tbody tr')).toHaveCount(2);
});

test("query failure renders a recoverable list error, not empty or SQL details", async ({
  page,
}) => {
  // This invalid UUID fails the real sessions predicate in PostgreSQL.
  await page.goto("/en/admin/sessions?when=all&collaborator=not-a-uuid");
  const error = page.locator('[data-slot="admin-state"][data-state="error"]');
  await expect(error).toBeVisible();
  await expect(error.getByRole("alert")).toBeVisible();
  await expect(error.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(page.locator('[data-state="empty"]')).toHaveCount(0);
  await expect(error).not.toContainText("invalid input syntax");
  await error.getByRole("button", { name: "Try again" }).click();
  await expect(error).toBeVisible();
  await page.goto("/en/admin/sessions?when=all");
  await waitForStreamedContent(page);
  await expect(page.locator('[data-slot="admin-data-table"]')).toBeVisible();
  await expect(page.locator('[data-state="error"]')).toHaveCount(0);
});
