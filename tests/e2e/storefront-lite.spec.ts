import { randomUUID } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import postgres from "postgres";
import { SEEDED_ADMIN_EMAIL, SEEDED_ADMIN_PASSWORD } from "./helpers/accounts";
import { assertLocalTestDatabase } from "./helpers/db-target";
import { waitForStreamedContent } from "./helpers/streaming";

const configuration = "/en/admin/settings/configuration";
const pin = "storefront.heroProductId";

async function search(page: Page, query: string) {
  await page.getByRole("searchbox", { name: "Search by product name or slug" }).fill(query);
  await page.getByRole("button", { name: "Search products" }).click();
  await page.waitForURL((url) => url.searchParams.get("heroSearch") === query);
}

test("Lite: pin a product outside the top four, follow live changes and restore Automatic", async ({
  page,
  browser,
  baseURL,
}) => {
  for (const target of [baseURL!, process.env.S3_ENDPOINT ?? "http://localhost:9002"]) {
    expect(["localhost", "127.0.0.1", "[::1]"]).toContain(new URL(target).hostname);
  }
  const db = postgres(assertLocalTestDatabase("storefront-lite.spec.ts"), {
    max: 2,
    onnotice: () => {},
  });
  const visitor = await browser.newPage({ baseURL }); // independent of the admin's session/router cache
  const prefix = `lite-${randomUUID().slice(0, 8)}`;
  const product = (name: string, price: number, was: number | null) => ({
    slug: `${prefix}-${name}`,
    title: `Lite ${name} ${prefix}`,
    id: randomUUID(),
    price,
    was,
  });
  const top = product("best", 90000, 100000); // 10% saves more than the second product's 90%.
  const manual = product("manual", 8000, null);
  const picks = [
    top,
    product("second", 1000, 10000),
    product("third", 5000, 9000),
    product("fourth", 6000, 8000),
    manual,
  ];
  const hero = visitor.getByTestId("home-hero");
  const grid = visitor.getByTestId("featured-grid");
  const choices = page.getByRole("combobox", { name: "Home page featured product" });
  const previous = async () =>
    (
      await db`select value ->> ${pin}::text as selection from app_settings where key='configuration'`
    )[0]?.selection;
  async function visit(locale: string, slug: string) {
    const res = await visitor.goto(`/${locale}`);
    expect(res?.status()).toBe(200);
    await waitForStreamedContent(visitor);
    await expect(visitor.locator("main h1")).toHaveCount(1);
    await expect(hero.locator("a").first()).toHaveAttribute("href", `/${locale}/products/${slug}`);
    await expect(hero.locator("a").last()).toHaveAttribute("href", `/${locale}/catalog`);
    const cards = grid.locator('[data-slot="product-card"]');
    await expect(cards).toHaveCount(4);
    await expect(cards.locator("h3")).toHaveText(picks.slice(0, 4).map((p) => p.title));
    await expect(grid.getByTestId("sale-badge")).toHaveCount(4);
    await expect(cards.first().locator("data")).toHaveAttribute("data-currency", "MXN");
  }
  try {
    // Do not overwrite a human's selection, even on a local database.
    expect((await previous()) ?? "auto").toBe("auto");
    await db.begin(async (tx) => {
      for (const item of picks) {
        await tx`insert into products (id,title,slug,description) values (${item.id},${item.title},${item.slug},${`Description of ${item.slug}`})`;
        const [variant] =
          await tx`insert into product_variants (product_id,sku,name,price_in_cents,compare_at_price_in_cents,currency) values (${item.id},${item.slug},'Default',${item.price},${item.was},'MXN') returning id`;
        await tx`insert into inventory_levels (variant_id,total_stock,available_stock) values (${variant!.id}, 8, 8)`;
      }
    });
    await visit("en", top.slug);
    await expect(hero.locator("h1")).toHaveText(top.title);
    await expect(hero.locator("s")).toBeVisible();
    await expect(hero).toContainText("Save");
    await expect(visitor.locator('main a[href*="category=apparel"]')).toHaveCount(0);
    await expect(visitor.getByTestId("newsletter-consent")).not.toBeChecked();
    await expect(visitor.getByTestId("newsletter-consent")).toHaveJSProperty("required", true);
    await expect(visitor.locator("main details[open]")).toHaveCount(0);

    await page.goto("/en/login");
    await page.locator('input[name="email"]').fill(SEEDED_ADMIN_EMAIL);
    await page.locator('input[name="password"]').fill(SEEDED_ADMIN_PASSWORD);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL(/\/en\/admin/);
    // Follow the same path available to a non-owner admin, not a deep link.
    await expect(page.getByTestId("nav-setup")).toHaveCount(0);
    await page.getByTestId("nav-group-operations").locator("summary").click();
    await page.getByTestId("nav-configuration").click();
    await expect(page).toHaveURL(configuration);
    await expect(page.getByTestId("nav-configuration")).toHaveAttribute("aria-current", "page");
    await expect(choices).toHaveValue("auto");
    await expect(page.getByTestId("settings-form").locator(`[name="${pin}"]`)).toHaveCount(0);
    await search(page, manual.slug);
    await choices.selectOption(manual.id);
    await page.getByTestId("hero-save").click();
    await expect(page.getByTestId("hero-saved")).toBeVisible();
    expect(await previous()).toBe(manual.id);
    await search(page, top.slug);
    await expect(choices).toHaveValue(manual.id); // pin outside the current search
    await visit("es-MX", manual.slug);
    await expect(hero.locator("h1")).toHaveText(manual.title);
    await expect(hero).toContainText(`Description of ${manual.slug}`);
    await expect(hero.locator("s")).toHaveCount(0);
    await expect(hero.locator("img")).toHaveCount(0); // no sample photo for missing media
    await expect(hero.locator("data")).toHaveAttribute("value", String(manual.price));

    // A new upload is visible without resaving the feature. Send a real 16x12 PNG
    // through the authenticated API; never put test keys or presigned URLs in the page.
    const uploads = `/api/v1/admin/products/${manual.id}/images`;
    const alt = `Photo ${prefix}`;
    const upload = await page.request.post(uploads, {
      data: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAABAAAAAMCAIAAADkharWAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQokWPQCC4iCTGMaggeDSUNbGEAAPkxscEHcm9oAAAAAElFTkSuQmCC",
        "base64",
      ),
      headers: { "content-type": "image/png", "x-alt-text": alt },
    });
    expect(upload.status()).toBe(201);
    const { data: image } = await upload.json();
    try {
      const renamed = `${manual.slug}-renamed`;
      await db`update products set slug=${renamed},title='New product name' where id=${manual.id}`;
      await visit("en", renamed);
      await expect(hero.locator("h1")).toHaveText("New product name");
      const photo = hero.getByRole("img", { name: alt });
      await expect(photo).toBeVisible();
      expect(decodeURIComponent((await photo.getAttribute("src"))!)).toContain(
        `/api/v1/products/${manual.id}/images/${image.id}`,
      );
      await expect
        .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth))
        .toBeGreaterThan(0);
      await hero.locator("a").first().click();
      await expect(visitor).toHaveURL(new RegExp(`/en/products/${renamed}$`));
      await expect(visitor.locator("h1")).toHaveText("New product name");
      await expect(visitor.getByRole("img", { name: alt })).toBeVisible();
    } finally {
      expect((await page.request.delete(`${uploads}/${image.id}`)).status()).toBe(204);
    }
    await db`update products set is_archived=true where id=${manual.id}`;
    await visit("en", top.slug);
    await page.reload();
    await expect(page.getByTestId("hero-form").locator("option:disabled")).toHaveCount(1);
    await choices.selectOption("auto");
    await page.getByTestId("hero-save").click();
    await expect(page.getByTestId("hero-saved")).toBeVisible();
    expect(await previous()).toBe("auto");
    await visit("es-MX", top.slug);

    await page.goto("/es-MX");
    await waitForStreamedContent(page);
    const account = page.getByTestId("account-popover-trigger");
    await account.press("Enter");
    const menu = page.getByTestId("account-popover-menu");
    await expect(menu.locator('a[href="/es-MX/admin"]')).toBeVisible();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Escape");
    await expect(account).toBeFocused();
    await expect(menu).not.toBeAttached();
  } finally {
    // On a failed run clear only this test's own pin, never another editor's changes.
    await db`update app_settings set value=value-${pin}::text where key='configuration' and value->>${pin}::text=${manual.id}`;
    await db`delete from products where id in ${db(picks.map((p) => p.id))}`;
    await db.end();
    await visitor.close();
  }
});

test("Lite: compact navigation, preferences, FAQ and explicit newsletter consent work by keyboard", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/es-MX");
  await waitForStreamedContent(page);
  const trigger = page.getByTestId("cookie-banner").getByRole("button", { name: "Preferencias" });
  await trigger.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Preferencias de Cookies" });
  await expect(dialog.getByRole("button", { name: "Cerrar preferencias" })).toBeFocused();
  await dialog.getByRole("checkbox").first().check();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.press("Enter");
  await expect(dialog.getByRole("checkbox").first()).not.toBeChecked();
  await dialog.getByRole("button", { name: "Guardar Preferencias" }).press("Enter");
  await expect(dialog).not.toBeAttached();
  await expect(page.getByTestId("cookie-banner")).not.toBeAttached();
  const nav = page.getByRole("button", { name: "Menú" });
  await nav.press("Enter");
  await expect(page.locator("header nav:visible a[aria-current=page]")).toHaveAttribute(
    "href",
    "/es-MX",
  );
  await page.keyboard.press("Tab");
  await page.keyboard.press("Escape");
  await expect(nav).toBeFocused();
  const searchButton = page.getByTestId("search-trigger");
  await searchButton.press("Enter");
  await expect(page.locator("header input[type=search]")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(searchButton).toBeFocused();
  await page.locator("main summary").first().press("Enter");
  await expect(page.locator("main details[open]")).toHaveCount(1);
  const link = page.getByTestId("consent-privacy-link");
  await expect(link).toHaveAttribute("href", "/es-MX/privacy");
  await expect(page.locator('label a[href$="/privacy"]')).toHaveCount(0);
  const [privacy] = await Promise.all([page.waitForEvent("popup"), link.press("Enter")]);
  await expect(privacy).toHaveURL(/\/es-MX\/privacy$/);
  await privacy.close();
  const checkbox = page.getByTestId("newsletter-consent");
  await expect(checkbox).not.toBeChecked();
  await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});
