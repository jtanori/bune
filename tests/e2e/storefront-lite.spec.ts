import { randomUUID } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import type { Sql } from "postgres";
import { hashPassword } from "@/modules/identity/password";
import { test } from "./helpers/storefront-lite-app";
import { waitForStreamedContent } from "./helpers/streaming";

const configuration = "/en/admin/settings/configuration";
const pin = "storefront.heroProductId";

function product(name: string, price: number, was: number | null, stock = 8) {
  const id = randomUUID();
  return { id, slug: `lite-${name}-${id}`, title: `Lite ${name}`, price, was, stock };
}

async function addOffers(db: Sql, items: ReturnType<typeof product>[]) {
  await db.begin(async (tx) => {
    for (const item of items) {
      await tx`insert into products (id, title, slug, description)
        values (${item.id}, ${item.title}, ${item.slug}, ${`Description of ${item.slug}`})`;
      const [variant] = await tx`insert into product_variants
        (product_id, sku, name, price_in_cents, compare_at_price_in_cents, currency)
        values (${item.id}, ${item.slug}, 'Default', ${item.price}, ${item.was}, 'MXN') returning id`;
      await tx`insert into inventory_levels (variant_id, total_stock, available_stock)
        values (${variant!.id}, ${item.stock}, ${item.stock})`;
    }
  });
}

async function signInAdmin(page: Page, db: Sql) {
  const id = randomUUID();
  const email = `lite-${id}@example.test`;
  const secret = randomUUID();
  const hash = await hashPassword(secret);
  await db`insert into users (id, email, role, password_hash) values (${id}, ${email}, 'admin', ${hash})`;
  await page.goto("/en/login");
  await page.locator('input[name="email"]').fill(email);
  await page.locator('input[name="password"]').fill(secret);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/en\/admin/);
  return id;
}

async function search(page: Page, query: string) {
  await page.getByRole("searchbox", { name: "Search by product name or slug" }).fill(query);
  await page.getByRole("button", { name: "Search products" }).click();
  await page.waitForURL((url) => url.searchParams.get("heroSearch") === query);
}

test("Lite: pin a product outside the top four, follow live changes and restore Automatic", async ({
  page,
  browser,
  baseURL,
  db,
  uploadKeys,
}) => {
  const visitor = await browser.newPage({ baseURL }); // independent of the admin's session/router cache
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
    expect((await previous()) ?? "auto").toBe("auto");
    expect(await db`select id from products limit 1`).toHaveLength(0);
    expect(await uploadKeys()).toEqual([]);
    await addOffers(db, picks);
    await visit("en", top.slug);
    await expect(hero.locator("h1")).toHaveText(top.title);
    await expect(hero.locator("s")).toBeVisible();
    await expect(hero).toContainText("Save");
    await expect(visitor.locator('main a[href*="category=apparel"]')).toHaveCount(0);
    await expect(visitor.getByTestId("newsletter-consent")).not.toBeChecked();
    await expect(visitor.getByTestId("newsletter-consent")).toHaveJSProperty("required", true);
    await expect(visitor.locator("main details[open]")).toHaveCount(0);

    const actor = await signInAdmin(page, db);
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
    const [save] = await Promise.all([
      page.waitForRequest(
        (r) => r.method() === "POST" && new URL(r.url()).pathname === configuration,
      ),
      page.getByTestId("hero-save").click(),
    ]);
    await expect(page.getByTestId("hero-saved")).toBeVisible();
    expect(await previous()).toBe(manual.id);
    // Replay the original submission, including its old expected value, before a reset.
    const changes = () =>
      db`select id from admin_audit_log where actor_user_id = ${actor} and entity_id = ${pin}`;
    expect(await changes()).toHaveLength(1);
    const retry = await page.request.fetch(save);
    expect(retry.status()).toBe(200);
    expect(await retry.text()).toContain('"code":"saved"');
    expect(await previous()).toBe(manual.id);
    expect(await changes()).toHaveLength(1);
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
    const alt = `Photo ${manual.slug}`;
    const upload = await page.request.post(uploads, {
      data: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAABAAAAAMCAIAAADkharWAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAGElEQVQokWPQCC4iCTGMaggeDSUNbGEAAPkxscEHcm9oAAAAAElFTkSuQmCC",
        "base64",
      ),
      headers: { "content-type": "image/png", "x-alt-text": alt },
    });
    expect(upload.status()).toBe(201);
    expect(await uploadKeys()).toEqual([expect.stringMatching(`^products/${manual.id}/`)]);
    const { data: image } = await upload.json();
    const photoPath = `/api/v1/products/${manual.id}/images/${image.id}`;
    const renamed = `${manual.slug}-renamed`;
    try {
      expect((await visitor.request.get(photoPath)).status()).toBe(200);
      await db`update products set slug=${renamed},title='New product name' where id=${manual.id}`;
      await visit("en", renamed);
      await expect(hero.locator("h1")).toHaveText("New product name");
      const photo = hero.getByRole("img", { name: alt });
      await expect(photo).toBeVisible();
      expect(decodeURIComponent((await photo.getAttribute("src"))!)).toContain(photoPath);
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
    expect(await uploadKeys()).toEqual([]);
    expect((await visitor.request.get(photoPath)).status()).toBe(404);
    await visit("en", renamed);
    await expect(hero.locator("img")).toHaveCount(0);
    await db`update products set is_archived=true where id=${manual.id}`;
    await visit("en", top.slug);
    await page.reload();
    await expect(page.getByTestId("hero-form").locator("option:disabled")).toHaveCount(1);
    await choices.selectOption("auto");
    await page.getByTestId("hero-save").click();
    await expect(page.getByTestId("hero-saved")).toBeVisible();
    expect(await previous()).toBe("auto");
    expect(await changes()).toHaveLength(2);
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
    await visitor.close();
    await db`delete from products where id in ${db(picks.map((p) => p.id))}`;
  }
});

test("Lite: distinguish no featured offers from an empty catalog", async ({ page, db }) => {
  const camera = product("camera", 90000, null, 0);
  const check = async (state: "empty" | "sold out" | "blank title") => {
    for (const locale of ["en", "es-MX"]) {
      await page.goto(`/${locale}`);
      await waitForStreamedContent(page);
      const hero = page.getByTestId("home-hero");
      await expect(hero.locator("h1")).toHaveText(
        locale === "en" ? "Explore Bune.mx" : "Descubre Bune.mx",
      );
      await expect(hero.locator("data, img")).toHaveCount(0);
      await expect(hero.getByRole("link")).toHaveAttribute("href", `/${locale}/catalog`);
      const empty = page.getByTestId("featured-grid-empty");
      await expect(empty).toContainText(
        locale === "en" ? "No featured products right now" : "Sin productos destacados por ahora",
      );
      await expect(page.locator('[data-slot="product-card"]')).toHaveCount(0);
      if (state === "blank title") continue; // General catalog visibility is independent of promotion.
      await empty.getByRole("link").click();
      await expect(page).toHaveURL(`/${locale}/catalog`);
      if (state === "sold out") {
        const card = page.locator(
          `[data-slot="product-card"][href="/${locale}/products/${camera.slug}"]`,
        );
        await expect(card).toContainText(locale === "en" ? "Out of stock" : "Agotado");
        await expect(page.getByTestId("catalog-empty")).toHaveCount(0);
      } else {
        await expect(page.getByTestId("catalog-empty")).toBeVisible();
      }
    }
  };
  await check("empty");
  try {
    await addOffers(db, [camera]);
    await check("sold out");
    await db`update products set title=${"\t \u00a0\n"} where id=${camera.id}`;
    await db`update inventory_levels set total_stock=2, available_stock=2
      where variant_id in (select id from product_variants where product_id=${camera.id})`;
    await check("blank title");
  } finally {
    await db`delete from products where id = ${camera.id}`;
  }
});

test("Lite: use automatic offers during a settings outage without a writable default", async ({
  page,
  db,
  browser,
  baseURL,
}) => {
  const top = product("camera", 90000, 100000);
  const manual = product("lens", 8000, null);
  const visitor = await browser.newPage({ baseURL });
  const show = async (locale: string, title: string) => {
    expect((await visitor.goto(`/${locale}`))?.status()).toBe(200);
    await waitForStreamedContent(visitor);
    await expect(visitor.getByTestId("home-hero").locator("h1")).toHaveText(title);
    await expect(visitor.getByTestId("featured-grid").locator("h3")).toHaveText([
      top.title,
      manual.title,
    ]);
  };
  try {
    await addOffers(db, [top, manual]);
    await signInAdmin(page, db);
    await page.goto(configuration);
    const choices = page.getByRole("combobox", { name: "Home page featured product" });
    await choices.selectOption(manual.id);
    await page.getByTestId("hero-save").click();
    await expect(page.getByTestId("hero-saved")).toBeVisible();
    await show("en", manual.title);

    // Test-owned DB only. Even a warmed cache is not a safe editor snapshot.
    await db`alter table app_settings rename to lite_settings_offline`;
    try {
      await page.reload();
      await expect(page.locator('[data-slot="admin-state"][data-state="error"]')).toBeVisible();
      await expect(page.getByTestId("hero-form")).toHaveCount(0);
      await expect(page.getByTestId("settings-form")).toHaveCount(0);
      for (const locale of ["en", "es-MX"]) await show(locale, top.title);
    } finally {
      await db`alter table lite_settings_offline rename to app_settings`;
    }
    await page.reload();
    await expect(choices).toHaveValue(manual.id);
    await expect(page.getByTestId("hero-save")).toBeEnabled();
    await show("es-MX", manual.title);
    await choices.selectOption("auto");
    await page.getByTestId("hero-save").click();
    await expect(page.getByTestId("hero-saved")).toBeVisible();
  } finally {
    await visitor.close();
    await db`delete from products where id in (${top.id}, ${manual.id})`;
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
