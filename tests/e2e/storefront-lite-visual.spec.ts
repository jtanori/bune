import { expect, type Locator, type Page } from "@playwright/test";
import { contrastRatio } from "@/themes/color-contrast";
import { test, addOffers, product, signInAdmin, uploadPhoto } from "./helpers/storefront-lite-app";
import { waitForStreamedContent } from "./helpers/streaming";

// A transparent control may be painted over artwork. Sample the rendered pixels
// at its top center, not a guessed ancestor background or a token swatch.
async function checkContrast(action: Locator, state: string) {
  const page = action.page();
  const { color, x, y } = await action.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.finished));
    const rect = element.getBoundingClientRect();
    return {
      color: getComputedStyle(element).color,
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top) - 5,
    };
  });
  const strip = await page.screenshot({ clip: { x, y, width: 1, height: 10 }, scale: "css" });
  const pixels = await page.evaluate(async (png) => {
    const blob = new Blob([Uint8Array.from(atob(png), (ch) => ch.charCodeAt(0))]);
    const image = await createImageBitmap(blob);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    return [...ctx.getImageData(0, 0, 1, 10).data];
  }, strip.toString("base64"));
  const hex = (rgb: number[]) => `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  const pixel = (row: number) => hex(pixels.slice(row * 4, row * 4 + 3));
  expect(color).toMatch(/^rgb\(/);
  const text = hex(color.match(/\d+/g)!.map(Number));
  // The top border is row 5; row 8 is padding, above the text.
  expect(contrastRatio(text, pixel(8)), `${action} ${state}`).toBeGreaterThanOrEqual(4.5);
  if (state === "focus") {
    // Two pixels of ring outside a two-pixel offset, visible against both sides.
    expect(contrastRatio(pixel(2), pixel(4)), `${action} ring/offset`).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(pixel(2), pixel(0)), `${action} ring/surface`).toBeGreaterThanOrEqual(3);
  }
}

for (const mode of ["light", "dark"]) {
  test(`Lite: inverse actions remain readable when hovered, pressed and focused in ${mode}`, async ({
    page,
    baseURL,
  }) => {
    await page.context().addCookies([{ name: "commerce_theme_mode", value: mode, url: baseURL! }]);
    await page.goto("/en");
    await waitForStreamedContent(page);
    await expect(page.locator("html")).toHaveAttribute("data-mode", mode);
    await page.getByTestId("cookie-banner").getByRole("button", { name: "Essential Only" }).click();
    const story = page.locator('main a[href="/en/about"]');
    const preferences = page
      .getByRole("contentinfo")
      .getByRole("button", { name: "Manage Cookie Preferences" });
    for (const action of [story, preferences]) {
      await page.mouse.move(1, 1);
      await action.evaluate((el) => el.scrollIntoView({ block: "center" }));
      await checkContrast(action, "normal");
      await action.hover();
      await checkContrast(action, "hover");
      await page.mouse.down();
      try {
        expect(await action.evaluate((el) => el.matches(":active"))).toBe(true);
        await checkContrast(action, "pressed");
        await page.mouse.move(1, 1);
        // Without :hover, a link's pressed state can inherit a different foreground.
        expect(await action.evaluate((el) => el.matches(":active:not(:hover)"))).toBe(true);
        await checkContrast(action, "pressed without hover");
      } finally {
        await page.mouse.up();
      }
      await action.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(action).toBeFocused();
      expect(await action.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
      await checkContrast(action, "focus");
    }
  });
}

const viewports = [
  [320, 720],
  [390, 844],
  [768, 1024],
  [1024, 1536],
  [1440, 900],
] as const;

test("Lite: long Spanish copy, product media, badges and consent fit the responsive landing", async ({
  page,
  browser,
  baseURL,
  db,
}) => {
  const camera = { ...product("camera", 90000, 100000), title: "Cámara".repeat(40) };
  const lens = product("lens", 8000, null);
  const description = "Consulta las especificaciones y las opciones disponibles. "
    .repeat(20)
    .trim();
  const visitor = await browser.newPage({ baseURL });
  try {
    await addOffers(db, [camera, lens]);
    await db`update products set description=${description} where id=${camera.id}`;
    // An owned image row whose object has gone missing must not leave a broken image.
    await db`insert into product_images (product_id, url) values (${lens.id}, ${`products/${lens.id}/missing.png`})`;
    await signInAdmin(page, db);
    const photo = await uploadPhoto(page, camera);
    try {
      for (const [mode, density] of [
        ["light", "comfortable"],
        ["dark", "compact"],
      ] as const) {
        await visitor.context().addCookies([
          { name: "commerce_theme_mode", value: mode, url: baseURL! },
          { name: "commerce_theme_density", value: density, url: baseURL! },
        ]);
        await visitor.goto("/es-MX");
        await waitForStreamedContent(visitor);
        if (mode === "light")
          await visitor.getByRole("button", { name: "Solo Esenciales" }).click();
        await expect(visitor.locator("html")).toHaveAttribute("data-mode", mode);
        await expect(visitor.locator("html")).toHaveAttribute("data-density", density);
        const hero = visitor.getByTestId("home-hero");
        const cards = visitor.locator('[data-slot="product-card"]');
        await expect(hero.locator("h1")).toHaveText(camera.title);
        await expect(hero.locator("h1 + p")).toHaveText(description);
        await expect(hero.getByText(/^Ahorra /)).toBeVisible();
        await expect(cards.first().locator("h3")).toHaveText(camera.title);
        await expect(cards.first().getByTestId("sale-badge")).toBeVisible();
        await cards.last().scrollIntoViewIfNeeded();
        await expect(cards.last().getByTestId("product-photo-placeholder")).toBeVisible();
        await expect(visitor.getByTestId("legal-identity")).not.toHaveText("");
        const photos = visitor.getByRole("img", { name: photo.alt });
        await expect(photos).toHaveCount(2);
        for (const [width, height] of viewports) {
          await visitor.setViewportSize({ width, height });
          await photos.evaluateAll(async (images) => {
            await document.fonts.ready;
            await Promise.all(images.map((img) => (img as HTMLImageElement).decode()));
          });
          await checkLayout(visitor, width, `${width}px ${mode} ${density}`);
        }
      }
    } finally {
      await photo.remove();
    }
  } finally {
    await visitor.close();
    await db`delete from products where id in (${camera.id}, ${lens.id})`;
  }
});

async function checkLayout(visitor: Page, width: number, context: string) {
  const hero = visitor.getByTestId("home-hero");
  const savings = hero.getByText(/^Ahorra /);
  const identity = visitor.getByTestId("legal-identity");
  await expect(identity, context).toBeVisible();
  await expect(visitor.getByTestId("newsletter-consent"), context).toBeVisible();
  await expect(visitor.getByTestId("consent-privacy-link"), context).toBeVisible();
  const clipped = await visitor
    .locator(
      [
        'main img, main [data-slot="badge"], main [data-slot="money"]',
        '[data-testid="home-hero"] span, main h1, main h3',
        'footer a, footer p, footer button, #newsletter-consent-hint, [data-testid="newsletter-submit"]',
      ].join(", "),
    )
    .evaluateAll((elements) =>
      elements
        .filter((el) => {
          const rect = el.getBoundingClientRect();
          const container = el
            .closest('[data-slot="product-card"], section, footer')!
            .getBoundingClientRect();
          return (
            !rect.width ||
            !rect.height ||
            rect.left < container.left - 1 ||
            rect.right > container.right + 1 ||
            rect.top < container.top - 1 ||
            rect.bottom > container.bottom + 1 ||
            el.scrollWidth > el.clientWidth + 1 ||
            (el instanceof HTMLImageElement && getComputedStyle(el).objectFit !== "contain")
          );
        })
        .map((el) => el.outerHTML.slice(0, 100)),
    );
  expect(clipped, context).toEqual([]);
  expect(
    await visitor.evaluate(() => document.documentElement.scrollWidth - innerWidth),
    context,
  ).toBe(0);
  const art = (await hero.getByRole("img").boundingBox())!;
  expect((await savings.boundingBox())!.y, context).toBeGreaterThanOrEqual(art.y + art.height);
  const email = (await visitor.getByTestId("newsletter-email-input").boundingBox())!;
  const submit = (await visitor.getByTestId("newsletter-submit").boundingBox())!;
  const groups = await visitor
    .locator("footer h3")
    .evaluateAll((titles) =>
      titles.map((title) => title.parentElement!.getBoundingClientRect().toJSON()),
    );
  expect(groups).toHaveLength(3);
  if (width < 640) {
    const faq = (await visitor.locator('main a[href="/es-MX/faq"]').boundingBox())!;
    const question = (await visitor.locator("main summary").first().boundingBox())!;
    expect(question.y, context).toBeGreaterThanOrEqual(faq.y + faq.height);
    const cta = (await hero.getByRole("link").last().boundingBox())!;
    expect(art.y, context).toBeGreaterThanOrEqual(cta.y + cta.height);
    expect(submit.y, context).toBeGreaterThanOrEqual(email.y + email.height);
    expect(submit.width).toEqual(email.width);
    const legal = (await identity.boundingBox())!;
    expect(groups[0].top, context).toBeGreaterThanOrEqual(legal.y + legal.height);
    expect(groups[1].top).toBeGreaterThanOrEqual(groups[0].bottom);
    expect(groups[2].top).toBeGreaterThanOrEqual(groups[1].bottom);
  } else {
    expect(submit.y, context).toEqual(email.y);
    expect(submit.x).toBeGreaterThanOrEqual(email.x + email.width);
    expect(new Set(groups.map((group) => group.top)).size).toBe(1);
  }
}
