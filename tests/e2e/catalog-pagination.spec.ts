import { test, expect, type Page } from "@playwright/test";
import postgres from "postgres";
import { waitForStreamedContent } from "./helpers/streaming";
import { assertLocalTestDatabase } from "./helpers/db-target";

/**
 * Storefront catalog pagination (ISS-190 / #176, SR-AC-05/06).
 *
 * The tests seed their own 30 products behind a unique prefix and always browse
 * through `?q=<prefix>`. Gate 4 and Gate 6 share one database, so isolation
 * comes from the prefix, not from "page 1 happens to be empty": the point of
 * the change is that page 1 now holds the newest 24 rows *whatever* else the
 * shared database contains.
 */

const PREFIX = "e2e-page-";
const PRODUCT_COUNT = 30;
const PAGE_SIZE = 24;

const sql = postgres(assertLocalTestDatabase("catalog-pagination.spec.ts"), {
  max: 2,
  onnotice: () => {},
});

test.beforeAll(async () => {
  await cleanup();
  // The prefix lives in the TITLE because storefront search covers title and
  // description only (ISS-190 decision 4) — a slug-only prefix would not be
  // findable through `?q=`. Alternate two product types so the
  // filter-preservation assertions have something to preserve.
  for (let index = 0; index < PRODUCT_COUNT; index += 1) {
    const [product] = await sql`
      insert into products (title, slug, description, product_type, created_at, updated_at)
      values (
        ${`${PREFIX}${String(index).padStart(2, "0")} Pagination Fixture`},
        ${`${PREFIX}${String(index).padStart(2, "0")}`},
        ${"Seeded by tests/e2e/catalog-pagination.spec.ts"},
        ${index % 3 === 0 ? "digital" : "physical"},
        ${sql`now() + (${index} || ' seconds')::interval`},
        now()
      )
      returning id`;
    const [variant] = await sql`
      insert into product_variants (product_id, sku, name, price_in_cents, currency, created_at, updated_at)
      values (
        ${product!.id},
        ${`${PREFIX}sku-${String(index).padStart(2, "0")}`},
        ${"Default"},
        ${1000 + index * 10},
        ${"USD"},
        now(),
        now()
      )
      returning id`;
    await sql`
      insert into inventory_levels (variant_id, total_stock, reserved_stock, available_stock)
      values (${variant!.id}, 5, 0, 5)`;
  }
});

test.afterAll(async () => {
  await cleanup();
  await sql.end();
});

async function cleanup() {
  // Cascade removes variants and their inventory levels.
  await sql`delete from products where slug like ${`${PREFIX}%`}`;
}

function cardCount(page: Page) {
  return page.locator('a[href*="/products/"]').count();
}

async function openCatalog(page: Page, query: string) {
  await page.goto(`/en/catalog?${query}`, { waitUntil: "domcontentloaded" });
  await waitForStreamedContent(page);
}

test.describe("Catalog pagination (ISS-190)", () => {
  test("splits the result set into 24 + 6 with no overlap", async ({ page }) => {
    await openCatalog(page, `q=${PREFIX}`);

    const range = page.getByTestId("catalog-range");
    await expect(range).toContainText(`Showing 1\u2013${PAGE_SIZE} of ${PRODUCT_COUNT} products`);
    await expect(page.locator('a[href*="/products/"]')).toHaveCount(PAGE_SIZE);

    const firstPageHrefs = await page
      .locator('a[href*="/products/"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));

    await page.locator('a[rel="next"]').click();
    await page.waitForURL(/page=2/);
    await waitForStreamedContent(page);

    await expect(page.getByTestId("catalog-range")).toContainText(
      `Showing ${PAGE_SIZE + 1}\u2013${PRODUCT_COUNT} of ${PRODUCT_COUNT} products`,
    );
    await expect(page.locator('a[href*="/products/"]')).toHaveCount(PRODUCT_COUNT - PAGE_SIZE);
    await expect(page.locator('a[rel="next"]')).toHaveCount(0);
    await expect(page.locator('a[rel="prev"]')).toHaveCount(1);

    const secondPageHrefs = await page
      .locator('a[href*="/products/"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute("href")));
    expect(firstPageHrefs).toHaveLength(PAGE_SIZE);
    expect(secondPageHrefs).toHaveLength(PRODUCT_COUNT - PAGE_SIZE);
    expect(new Set([...firstPageHrefs, ...secondPageHrefs]).size).toBe(PRODUCT_COUNT);
  });

  test("preserves the search and sort when paging", async ({ page }) => {
    await openCatalog(page, `q=${PREFIX}&sort=price-asc`);
    await expect(page.locator('a[href*="/products/"]')).toHaveCount(PAGE_SIZE);

    const nextHref = await page.locator('a[rel="next"]').getAttribute("href");
    expect(nextHref).toContain(`q=${PREFIX}`);
    expect(nextHref).toContain("sort=price-asc");
    expect(nextHref).toContain("page=2");

    await page.locator('a[rel="next"]').click();
    await page.waitForURL(/page=2/);
    await waitForStreamedContent(page);

    // The second page of an ascending price sort is the more expensive half.
    await expect(page.locator('[name="q"]')).toHaveValue(PREFIX);
    await expect(page.locator('[name="sort"]')).toHaveValue("price-asc");

    const previousHref = await page.locator('a[rel="prev"]').getAttribute("href");
    expect(previousHref).toContain(`q=${PREFIX}`);
    expect(previousHref).toContain("sort=price-asc");
    // Page 1 is the canonical URL: no page=1.
    expect(previousHref).not.toContain("page=");
  });

  test("applying a filter resets to page 1", async ({ page }) => {
    await openCatalog(page, `q=${PREFIX}&page=2`);
    await expect(page.getByTestId("catalog-range")).toContainText("25");

    await page.locator('[name="inStock"]').selectOption("1");
    await page.locator("form button[type=submit]").click();
    await page.waitForURL((url) => !url.searchParams.has("page"));
    await waitForStreamedContent(page);

    await expect(page.getByTestId("catalog-range")).toContainText(
      `Showing 1\u2013${PAGE_SIZE} of ${PRODUCT_COUNT} products`,
    );
    expect(new URL(page.url()).searchParams.get("inStock")).toBe("1");
  });

  test("shows an honest out-of-range state instead of a fake empty catalog", async ({ page }) => {
    await openCatalog(page, `q=${PREFIX}&page=99`);

    const outOfRange = page.getByTestId("catalog-page-out-of-range");
    await expect(outOfRange).toBeVisible();
    await expect(page.getByTestId("catalog-range")).toContainText(`of ${PRODUCT_COUNT} products`);
    await expect(page.getByTestId("catalog-empty")).toHaveCount(0);
    await expect(page.getByTestId("catalog-no-results")).toHaveCount(0);
    await expect(page.locator('a[href*="/products/"]')).toHaveCount(0);

    // Scoped to the EmptyState: the footer carries its own recovery link with
    // a distinct accessible name ("Back to the first page of results").
    await outOfRange.getByRole("link", { name: "Back to the first page" }).click();
    await page.waitForURL((url) => !url.searchParams.has("page"));
    await waitForStreamedContent(page);
    await expect(page.locator('a[href*="/products/"]')).toHaveCount(PAGE_SIZE);
  });

  test("normalizes an invalid page value to page 1", async ({ page }) => {
    await openCatalog(page, `q=${PREFIX}&page=abc`);
    await expect(page.getByTestId("catalog-range")).toContainText(
      `Showing 1\u2013${PAGE_SIZE} of ${PRODUCT_COUNT} products`,
    );
    await expect(page.locator('a[href*="/products/"]')).toHaveCount(PAGE_SIZE);
  });

  test("keeps the two empty states distinct", async ({ page }) => {
    await openCatalog(page, `q=${PREFIX}-no-such-product`);
    await expect(page.getByTestId("catalog-no-results")).toBeVisible();
    await expect(page.getByTestId("catalog-empty")).toHaveCount(0);
    await expect(page.getByTestId("catalog-pagination")).toHaveCount(0);
  });
});
