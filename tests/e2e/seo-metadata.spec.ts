import { test, expect } from "@playwright/test";
import { waitForStreamedContent } from "./helpers/streaming";

/**
 * ISS-114 SEO E2E (SEO-AC-01/02/03/04): runtime sitemap + robots policy,
 * PDP JSON-LD Product/Breadcrumb block, OG metadata, and the newsletter
 * success state. Runs against the production build (`npm run start`).
 */
test.describe("SEO metadata, sitemap & robots (ISS-114)", () => {
  test("serves /sitemap.xml with locale-prefixed product URLs and lastmod", async ({ page }) => {
    const response = await page.request.get("/sitemap.xml");
    expect(response.status()).toBe(200);
    expect(response.headers()["content-type"]).toContain("xml");

    const body = await response.text();
    // Both routed locales appear for the seeded PDP.
    expect(body).toContain("/en/products/minimalist-wool-hoodie");
    expect(body).toContain("/es-MX/products/minimalist-wool-hoodie");
    // Static routes are present too.
    expect(body).toContain("/en/catalog");
    // Product entries carry lastModified.
    expect(body).toContain("<lastmod>");
  });

  test("serves /robots.txt with the sensitive-route policy and sitemap reference", async ({
    page,
  }) => {
    const response = await page.request.get("/robots.txt");
    expect(response.status()).toBe(200);

    const body = await response.text();
    expect(body).toContain("User-Agent: *");
    // Locale-prefixed sensitive routes are disallowed (admin, checkout, login, api).
    expect(body).toContain("/en/admin");
    expect(body).toContain("/en/checkout");
    expect(body).toContain("/en/login");
    expect(body).toContain("/api");
    // Public sitemap is referenced.
    expect(body).toContain("Sitemap:");
    expect(body).toContain("/sitemap.xml");
  });

  test("PDP renders Product+Breadcrumb JSON-LD and OG/Twitter/canonical metadata", async ({
    page,
  }) => {
    const response = await page.goto("/en/products/minimalist-wool-hoodie");
    expect(response?.status()).toBe(200);

    // Check the actual HTML tags, not the escaped Flight payload. This catches
    // server-rendered duplicates independently of hydration/streaming timing.
    const html = await response!.text();
    expect(html.match(/<h1(?:\s|>)/g) ?? []).toHaveLength(1);
    expect(html.match(/<script\b[^>]*\bid="pdp-product-json-ld"/g) ?? []).toHaveLength(1);

    await waitForStreamedContent(page);
    await expect(page.locator("h1")).toHaveCount(1);

    // OG + canonical metadata (SEO-AC-03).
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
      "content",
      /Minimalist Wool Hoodie/,
    );
    await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "website");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      /\/en\/products\/minimalist-wool-hoodie/,
    );
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", /summary/);

    // JSON-LD block (SEO-AC-02) — parse and assert the schema.org shape.
    // Preserve strict cardinality, including hidden elements, after streaming.
    await expect(page.locator("#pdp-product-json-ld")).toHaveCount(1);
    const raw = await page
      .locator('script[type="application/ld+json"]#pdp-product-json-ld')
      .textContent();
    expect(raw).toBeTruthy();
    const doc = JSON.parse(raw!);
    expect(doc["@context"]).toBe("https://schema.org");

    const graph = doc["@graph"] as Array<Record<string, unknown>>;
    const product = graph.find((node) => node["@type"] === "Product");
    expect(product).toBeDefined();
    expect(product!.name).toBe("Minimalist Wool Hoodie");

    const offers = product!.offers as Array<Record<string, unknown>>;
    expect(offers.length).toBeGreaterThan(0);
    for (const offer of offers) {
      expect(typeof offer.price).toBe("number");
      expect(offer.price).toBeGreaterThan(0);
      expect(["USD", "MXN"]).toContain(offer.priceCurrency);
      expect(["https://schema.org/InStock", "https://schema.org/OutOfStock"]).toContain(
        offer.availability,
      );
    }

    const breadcrumb = graph.find((node) => node["@type"] === "BreadcrumbList");
    expect(breadcrumb).toBeDefined();
    const items = breadcrumb!.itemListElement as Array<Record<string, unknown>>;
    expect(items.map((item) => item.position)).toEqual([1, 2, 3]);
    expect(items[items.length - 1]!.name).toBe("Minimalist Wool Hoodie");
  });

  test("catalog has one heading and ItemList in SSR and the settled DOM", async ({ page }) => {
    const response = await page.goto("/en/catalog");
    expect(response?.status()).toBe(200);
    const html = await response!.text();
    expect(html.match(/<h1(?:\s|>)/g) ?? []).toHaveLength(1);
    expect(html.match(/<script\b[^>]*\bid="catalog-item-list-json-ld"/g) ?? []).toHaveLength(1);

    // Include hidden elements: persistent hidden duplicates must also fail.
    await waitForStreamedContent(page);
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.locator("h1")).toHaveText("Product Catalog");
    await expect(page.locator("#catalog-item-list-json-ld")).toHaveCount(1);
    const raw = await page.locator("#catalog-item-list-json-ld").textContent();
    expect(JSON.parse(raw!)["@type"]).toBe("ItemList");
  });

  test("newsletter submit shows the success state", async ({ page }) => {
    await page.goto("/en");
    // Dismiss cookie banner if it covers the section.
    const acceptCookies = page.getByTestId("cookie-accept-all");
    if (await acceptCookies.isVisible()) {
      await acceptCookies.click();
    }

    const section = page.getByTestId("newsletter-section");
    await section.scrollIntoViewIfNeeded();

    const uniqueEmail = `seo-e2e-${Date.now()}@example.test`;
    await page.getByTestId("newsletter-email-input").fill(uniqueEmail);

    // ISS-127 AC-05: consent is required and the server enforces it, so a
    // submit without the checkbox must NOT show the success copy. Proving the
    // refusal here is what makes the ticked path below meaningful.
    await page.getByTestId("newsletter-submit").click();
    await expect(section).toContainText("accept the privacy notice", { timeout: 20_000 });
    await expect(section).not.toContainText("Welcome aboard");

    // Now accept explicitly, as a visitor would.
    await page.getByTestId("newsletter-consent").check();
    await page.getByTestId("newsletter-submit").click();

    // Server action persists the row and the form flips to the success copy.
    await expect(section).toContainText("Welcome aboard", { timeout: 20_000 });
  });
});
