import { test, expect } from "@playwright/test";
import { waitForStreamedContent } from "./helpers/streaming";

/**
 * ISS-113 storefront surface: sale pricing (display-only) and public product
 * attributes (filterable facets + PDP spec list).
 *
 * Assertions are located by product href rather than result counts: Gate 4 and
 * Gate 6 share one database, so integration-test fixture rows may coexist with
 * the seeded demo products.
 *
 * ISS-190: the catalog became paginated (24/page) and `featured` is newest-first,
 * so "the seeded hoodie is on unfiltered page 1" stopped being true once other
 * fixtures accumulated newer rows. The two unfiltered visits below are now
 * `?q=`-scoped to the product they assert on. The badge, price and facet
 * assertions are unchanged — this narrows *which page* is inspected, not *what*
 * must be true of the product.
 */

const HOODIE_HREF = 'a[href*="/products/minimalist-wool-hoodie"]';
const CONSULT_HREF = 'a[href*="/products/1-on-1-architecture-consultation"]';

test.describe("Catalog sale pricing & attribute facets (ISS-113)", () => {
  test("shows a sale badge on the discounted seeded product card", async ({ page }) => {
    await page.goto("/en/catalog?q=Minimalist%20Wool%20Hoodie", { waitUntil: "domcontentloaded" });
    await waitForStreamedContent(page);

    const hoodieCard = page.locator(HOODIE_HREF).first();
    await expect(hoodieCard).toBeVisible();
    // Seeded compare-at (15000) > price (12000) -> sale badge + strikethrough "was" price.
    await expect(hoodieCard.getByTestId("sale-badge")).toBeVisible();
    await expect(hoodieCard).toContainText("150.00");
    await expect(hoodieCard).toContainText("120.00");
  });

  test("shows no sale badge on a product without a compare-at price", async ({ page }) => {
    await page.goto("/en/catalog?q=Architecture%20Consultation", { waitUntil: "domcontentloaded" });
    await waitForStreamedContent(page);

    const consultCard = page.locator(CONSULT_HREF).first();
    await expect(consultCard).toBeVisible();
    await expect(consultCard.getByTestId("sale-badge")).toHaveCount(0);
  });

  test("filters the catalog by public attribute facets", async ({ page }) => {
    await page.goto("/en/catalog?attr_material=Merino%20Wool", { waitUntil: "domcontentloaded" });
    await waitForStreamedContent(page);

    // Hoodie carries attributes.material = "Merino Wool"; the consultation does not.
    await expect(page.locator(HOODIE_HREF).first()).toBeVisible();
    await expect(page.locator(CONSULT_HREF)).toHaveCount(0);

    // Facet matching is case-insensitive.
    await page.goto("/en/catalog?attr_material=merino%20wool", { waitUntil: "domcontentloaded" });
    await waitForStreamedContent(page);
    await expect(page.locator(HOODIE_HREF).first()).toBeVisible();

    // An attribute value no product carries yields the empty state, not a crash.
    await page.goto("/en/catalog?attr_fit=Slim", { waitUntil: "domcontentloaded" });
    await waitForStreamedContent(page);
    await expect(page.locator(HOODIE_HREF)).toHaveCount(0);
  });

  test("PDP renders the sale block and the attributes spec list", async ({ page }) => {
    await page.goto("/en/products/minimalist-wool-hoodie", { waitUntil: "domcontentloaded" });
    await waitForStreamedContent(page);

    await expect(page.getByTestId("sale-badge")).toBeVisible();
    await expect(page.getByTestId("compare-at-price")).toContainText("150.00");

    const specs = page.getByTestId("product-attributes");
    await expect(specs).toBeVisible();
    await expect(specs).toContainText("Merino Wool");
    await expect(specs).toContainText("Regular");
  });
});
