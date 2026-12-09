import { test, expect } from "@playwright/test";
import postgres from "postgres";
import { assertLocalTestDatabase } from "./helpers/db-target";

/**
 * Theming override (THEME_PACKS active).
 *
 * Runs only when the server was built and started with a screens pack, which
 * is the only way to exercise the `children`-ignoring path: a full-screen pack
 * may draw its own CatalogScreen from `props.products` and drop the route body
 * entirely.
 */

const PREFIX = "e2e-theme-paging-";

test.describe("Theming override (THEME_PACKS active)", () => {
  test.skip(!process.env.THEME_PACKS, "requires THEME_PACKS=<pack> at server start");

  test("renders the registered hero slot override", async ({ page }) => {
    // Slot overrides come from slot packs (atelier-sample); the screens packs
    // replace whole screens and register no slots, so this case is about the
    // pack that actually ships a hero.
    test.skip(
      !process.env.THEME_PACKS?.includes("atelier"),
      "requires a slot pack (THEME_PACKS=atelier-sample)",
    );
    await page.goto("/en", { waitUntil: "domcontentloaded" });
    await expect(page.locator('[data-slot="hero"]')).toBeVisible();
  });

  test.describe("catalog paging survives a screen override", () => {
    // Only a *screens* pack replaces CatalogScreen and can discard the route
    // body; slot packs like atelier-sample leave the default screen (and its
    // fallback) in place, so there is no override to survive.
    const screensPack = Boolean(process.env.THEME_PACKS?.includes("editorial"));
    test.skip(!screensPack, "requires a screens pack (THEME_PACKS=editorial-reference)");

    // 30 products seeded behind a unique prefix, browsed through `?q=` so the
    // assertions do not depend on the rest of the shared database.
    const sql = postgres(assertLocalTestDatabase("theme-override.spec.ts"), {
      max: 2,
      onnotice: () => {},
    });

    test.beforeAll(async () => {
      await cleanup();
      for (let index = 0; index < 30; index += 1) {
        const suffix = String(index).padStart(2, "0");
        const [product] = await sql`
          insert into products (title, slug, description, product_type, created_at, updated_at)
          values (
            ${`${PREFIX}${suffix} Fixture`},
            ${`${PREFIX}${suffix}`},
            ${"Seeded by tests/e2e/theme-override.spec.ts"},
            ${"physical"},
            ${sql`now() + (${index} || ' seconds')::interval`},
            now()
          )
          returning id`;
        await sql`
          insert into product_variants (product_id, sku, name, price_in_cents, currency, is_active)
          values (${product.id}, ${`${PREFIX}sku-${suffix}`}, 'Default', 1000, 'USD', true)`;
      }
    });

    test.afterAll(async () => {
      await cleanup();
      await sql.end();
    });

    test("page 1 keeps the footer and reaches the products past the window", async ({ page }) => {
      await page.goto(`/en/catalog?q=${PREFIX}`, { waitUntil: "domcontentloaded" });

      // The override really is in charge: it draws its own catalog markup.
      // `.first()` because the route body is still in the DOM as the
      // (hidden) fallback the override discarded.
      await expect(page.locator('[data-screen="catalog"]').first()).toBeVisible();

      // ...and the route's footer is still there, as a sibling of the screen.
      // `.filter({ visible: true })` skips the copy the discarded fallback
      // still contributes to the DOM.
      const footer = page.getByTestId("catalog-pagination").filter({ visible: true });
      await expect(footer).toBeVisible();
      await expect(footer.getByRole("link", { name: "Next page" })).toBeVisible();

      await footer.getByRole("link", { name: "Next page" }).click();
      await page.waitForURL((url) => url.searchParams.get("page") === "2");

      // The last six products are reachable — the exact failure mode of
      // dropping the footer: 30 products, a 24-row page, and no way to page.
      await expect(page.locator(`text=${PREFIX}05 Fixture`)).toBeVisible();
      await expect(page.locator(`text=${PREFIX}00 Fixture`)).toBeVisible();
      await expect(page.getByTestId("catalog-pagination").filter({ visible: true })).toBeVisible();
    });

    test("an out-of-range page still offers a way back", async ({ page }) => {
      await page.goto(`/en/catalog?q=${PREFIX}&page=9`, { waitUntil: "domcontentloaded" });

      await expect(page.locator('[data-screen="catalog"]').first()).toBeVisible();

      // The recovery EmptyState lives in the route body, which the override
      // discards — so the footer must carry the return trip on its own.
      const footer = page.getByTestId("catalog-pagination").filter({ visible: true });
      await expect(footer).toBeVisible();
      const previous = footer.getByRole("link", { name: "Previous page" });
      await expect(previous).toBeVisible();

      await previous.click();
      await page.waitForURL((url) => url.searchParams.get("page") === "8");
    });

    async function cleanup() {
      await sql`delete from products where slug like ${`${PREFIX}%`}`;
    }
  });
});
