import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Unit tests for the ISS-114 SEO + marketing surface (SEO-AC-01/02/03/06):
 * JSON-LD builders, sitemap URL construction (locale prefixes + hreflang),
 * page metadata (canonical/OG/Twitter), and newsletter email normalization.
 *
 * The DB-backed sitemap is exercised against a mocked `db` client so this file
 * stays in `tests/unit` (no Postgres required).
 */

const mockState = vi.hoisted(() => ({
  productRows: [] as Array<{ slug: string; updatedAt: Date }>,
}));

vi.mock("@/infrastructure/db/client", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: () => Promise.resolve(mockState.productRows),
      }),
    }),
  },
}));

import {
  breadcrumbListJsonLd,
  itemListJsonLd,
  productJsonLd,
  productPageJsonLd,
  serializeJsonLd,
} from "@/modules/seo/json-ld";
import { absoluteUrl, siteUrl } from "@/modules/seo/site-url";
import { buildPageMetadata, localePath } from "@/modules/seo/metadata";
import { normalizeNewsletterEmail } from "@/modules/marketing/newsletter";
import generateSitemap from "@/app/sitemap";

const SCHEMA = "https://schema.org";

describe("Unit: JSON-LD builders (SEO-AC-02)", () => {
  it("maps variant priceInCents to an Offer price in major units", () => {
    const doc = productJsonLd({
      title: "Hoodie",
      offers: [{ priceInCents: 5900, currency: "USD", availableStock: 5 }],
    });
    const offers = doc.offers as Array<Record<string, unknown>>;
    expect(offers).toHaveLength(1);
    expect(offers[0]!.price).toBe(59);
    expect(offers[0]!.priceCurrency).toBe("USD");
  });

  it("keeps minor-unit precision (5999 -> 59.99, 1050 -> 10.5)", () => {
    const doc = productJsonLd({
      title: "x",
      offers: [
        { priceInCents: 5999, currency: "MXN", availableStock: 1 },
        { priceInCents: 1050, currency: "MXN", availableStock: 1 },
      ],
    });
    const offers = doc.offers as Array<Record<string, unknown>>;
    expect(offers[0]!.price).toBe(59.99);
    expect(offers[1]!.price).toBe(10.5);
  });

  it("never emits sale (compare-at) prices — Offer shape is price/currency/availability only", () => {
    const doc = productJsonLd({
      title: "x",
      offers: [{ priceInCents: 5900, currency: "USD", availableStock: 2 }],
    });
    const offer = (doc.offers as Array<Record<string, unknown>>)[0]!;
    expect(Object.keys(offer).sort()).toEqual([
      "@type",
      "availability",
      "price",
      "priceCurrency",
    ]);
    expect(offer.price).toBe(59); // base price, not any discounted figure
  });

  it("derives availability from stock (InStock when > 0, OutOfStock at 0)", () => {
    const inStock = productJsonLd({
      title: "x",
      offers: [{ priceInCents: 100, currency: "USD", availableStock: 1 }],
    });
    const outOfStock = productJsonLd({
      title: "x",
      offers: [{ priceInCents: 100, currency: "USD", availableStock: 0 }],
    });
    expect((inStock.offers as Array<Record<string, unknown>>)[0]!.availability).toBe(
      `${SCHEMA}/InStock`,
    );
    expect((outOfStock.offers as Array<Record<string, unknown>>)[0]!.availability).toBe(
      `${SCHEMA}/OutOfStock`,
    );
  });

  it("emits breadcrumb ListItems in positional order (position = index + 1)", () => {
    const doc = breadcrumbListJsonLd([
      { name: "Home", url: "https://shop.test/en" },
      { name: "Catalog", url: "https://shop.test/en/catalog" },
      { name: "Hoodie", url: "https://shop.test/en/products/hoodie" },
    ]);
    const elements = doc.itemListElement as Array<Record<string, unknown>>;
    expect(elements.map((el) => el.position)).toEqual([1, 2, 3]);
    expect(elements.map((el) => el.name)).toEqual(["Home", "Catalog", "Hoodie"]);
    expect(doc["@type"]).toBe("BreadcrumbList");
    expect(doc["@context"]).toBe(SCHEMA);
  });

  it("builds a catalog ItemList with sequential positions and absolute URLs", () => {
    const doc = itemListJsonLd([
      { name: "A", url: "https://shop.test/en/products/a" },
      { name: "B", url: "https://shop.test/en/products/b" },
    ]);
    expect(doc["@type"]).toBe("ItemList");
    const elements = doc.itemListElement as Array<Record<string, unknown>>;
    expect(elements).toEqual([
      { "@type": "ListItem", position: 1, name: "A", url: "https://shop.test/en/products/a" },
      { "@type": "ListItem", position: 2, name: "B", url: "https://shop.test/en/products/b" },
    ]);
  });

  it("combines Product + BreadcrumbList into a single @graph document", () => {
    const doc = productPageJsonLd({
      product: {
        title: "Hoodie",
        description: "Warm",
        images: ["https://cdn.test/hoodie.jpg"],
        offers: [{ priceInCents: 5900, currency: "USD", availableStock: 3 }],
        url: "https://shop.test/en/products/hoodie",
        sku: "H-001",
      },
      breadcrumb: [
        { name: "Home", url: "https://shop.test/en" },
        { name: "Hoodie", url: "https://shop.test/en/products/hoodie" },
      ],
    });
    expect(doc["@context"]).toBe(SCHEMA);
    const graph = doc["@graph"] as Array<Record<string, unknown>>;
    expect(graph).toHaveLength(2);
    expect(graph[0]!["@type"]).toBe("Product");
    expect(graph[0]!.sku).toBe("H-001");
    expect(graph[0]!.image).toEqual(["https://cdn.test/hoodie.jpg"]);
    expect(graph[1]!["@type"]).toBe("BreadcrumbList");
  });

  it("serializes JSON-LD with `<` escaped so values cannot break out of the script tag", () => {
    const payload = { name: "</script><script>alert(1)</script>" };
    const serialized = serializeJsonLd(payload);
    expect(serialized).not.toContain("<");
    expect(serialized).toContain("\\u003c");
    expect(JSON.parse(serialized)).toEqual(payload);
  });
});

describe("Unit: site URL helpers (SEO-AC-06)", () => {
  const originalAppUrl = process.env.APP_URL;
  const originalPublicUrl = process.env.NEXT_PUBLIC_APP_URL;

  beforeEach(() => {
    delete process.env.APP_URL;
    delete process.env.NEXT_PUBLIC_APP_URL;
  });

  afterEach(() => {
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
    if (originalPublicUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = originalPublicUrl;
  });

  it("prefers APP_URL, falls back to NEXT_PUBLIC_APP_URL, strips trailing slashes", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://shop.test/";
    expect(siteUrl()).toBe("https://shop.test");
    process.env.APP_URL = "https://primary.test//";
    expect(siteUrl()).toBe("https://primary.test");
  });

  it("absoluteUrl prefixes root-relative paths and passes absolute URLs through", () => {
    process.env.APP_URL = "https://shop.test";
    expect(absoluteUrl("/en/products/hoodie")).toBe("https://shop.test/en/products/hoodie");
    expect(absoluteUrl("en")).toBe("https://shop.test/en");
    expect(absoluteUrl("https://cdn.test/x.jpg")).toBe("https://cdn.test/x.jpg");
  });
});

describe("Unit: page metadata (SEO-AC-03)", () => {
  beforeEach(() => {
    process.env.APP_URL = "https://shop.test";
  });

  afterEach(() => {
    delete process.env.APP_URL;
  });

  it("localePath prepends the locale segment and normalizes the root path", () => {
    expect(localePath("en", "/")).toBe("/en");
    expect(localePath("es-MX", "/products/hoodie")).toBe("/es-MX/products/hoodie");
    expect(localePath("en", "/catalog/")).toBe("/en/catalog");
  });

  it("builds canonical + hreflang alternates for every routed locale plus x-default", () => {
    const meta = buildPageMetadata({
      locale: "en",
      path: "/products/hoodie",
      title: "Hoodie",
    });
    expect(meta.alternates?.canonical).toBe("https://shop.test/en/products/hoodie");
    const languages = meta.alternates?.languages as Record<string, string>;
    expect(languages.en).toBe("https://shop.test/en/products/hoodie");
    expect(languages["es-MX"]).toBe("https://shop.test/es-MX/products/hoodie");
    expect(languages["x-default"]).toBe("https://shop.test/en/products/hoodie");
  });

  it("emits OG + Twitter fields, switching the card type when images exist", () => {
    // Next types `openGraph`/`twitter` as discriminated unions; the emitted
    // fields live on the base members, so read them through loose casts.
    const noImages = buildPageMetadata({
      locale: "es-MX",
      path: "/catalog",
      title: "Catálogo",
      description: "Todo",
    });
    const noImagesOg = noImages.openGraph as { type?: string; locale?: string; siteName?: string };
    const noImagesTw = noImages.twitter as { card?: string };
    expect(noImagesOg.type).toBe("website");
    expect(noImagesOg.locale).toBe("es_MX");
    expect(noImagesOg.siteName).toBe("Commerce Starter");
    expect(noImagesTw.card).toBe("summary");

    const withImages = buildPageMetadata({
      locale: "en",
      path: "/products/hoodie",
      title: "Hoodie",
      images: ["/images/hoodie.jpg", "https://cdn.test/hoodie-2.jpg"],
    });
    const withImagesTw = withImages.twitter as { card?: string };
    expect(withImagesTw.card).toBe("summary_large_image");
    // Region-less "en" must not produce an invalid territory code ("en_EN").
    expect((withImages.openGraph as { locale?: string }).locale).toBe("en_US");
    const ogImages = withImages.openGraph?.images as Array<{ url: string }>;
    expect(ogImages.map((img) => img.url)).toEqual([
      "https://shop.test/images/hoodie.jpg",
      "https://cdn.test/hoodie-2.jpg",
    ]);
  });
});

describe("Unit: newsletter email normalization (SEO-AC-04)", () => {
  it("trims and lowercases valid emails", () => {
    expect(normalizeNewsletterEmail("  Foo@Example.COM ")).toBe("foo@example.com");
    expect(normalizeNewsletterEmail("a.b+c@d.co")).toBe("a.b+c@d.co");
  });

  it("rejects empty, malformed, and oversized inputs", () => {
    expect(normalizeNewsletterEmail("")).toBeNull();
    expect(normalizeNewsletterEmail("   ")).toBeNull();
    expect(normalizeNewsletterEmail("not-an-email")).toBeNull();
    expect(normalizeNewsletterEmail("a@b")).toBeNull(); // domain without a dot fails email()
    expect(normalizeNewsletterEmail(`${"x".repeat(300)}@example.com`)).toBeNull();
  });
});

describe("Unit: sitemap construction (SEO-AC-01)", () => {
  const originalAppUrl = process.env.APP_URL;

  beforeEach(() => {
    process.env.APP_URL = "https://shop.test";
    mockState.productRows = [
      { slug: "alpha-hoodie", updatedAt: new Date("2026-01-15T10:00:00Z") },
      { slug: "beta-print", updatedAt: new Date("2026-02-20T12:30:00Z") },
    ];
  });

  afterEach(() => {
    if (originalAppUrl === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = originalAppUrl;
  });

  it("emits locale-prefixed entries for home + catalog + every product", async () => {
    const entries = await generateSitemap();
    const urls = entries.map((entry) => entry.url);

    // 11 static routes x 2 locales + 2 products x 2 locales = 26 entries.
    // (Audit F-SEO02: institutional pages are now in the sitemap.)
    expect(entries).toHaveLength(26);
    expect(urls).toContain("https://shop.test/en/about");
    expect(urls).toContain("https://shop.test/es-MX/privacy");
    expect(urls).toContain("https://shop.test/en");
    expect(urls).toContain("https://shop.test/es-MX");
    expect(urls).toContain("https://shop.test/en/catalog");
    expect(urls).toContain("https://shop.test/es-MX/catalog");
    expect(urls).toContain("https://shop.test/en/products/alpha-hoodie");
    expect(urls).toContain("https://shop.test/es-MX/products/beta-print");
    // Archived products never reach the sitemap (query filters isArchived).
    expect(urls.some((url) => url.includes("archived"))).toBe(false);
  });

  it("sets lastModified from products.updatedAt on product entries only", async () => {
    const entries = await generateSitemap();
    const product = entries.find((entry) => entry.url.endsWith("/en/products/alpha-hoodie"));
    expect(product?.lastModified).toEqual(new Date("2026-01-15T10:00:00Z"));
    const home = entries.find((entry) => entry.url === "https://shop.test/en");
    expect(home?.lastModified).toBeUndefined();
  });

  it("attaches hreflang alternates covering every routed locale", async () => {
    const entries = await generateSitemap();
    const product = entries.find((entry) =>
      entry.url.endsWith("/es-MX/products/alpha-hoodie"),
    );
    const languages = product?.alternates?.languages as Record<string, string>;
    expect(languages.en).toBe("https://shop.test/en/products/alpha-hoodie");
    expect(languages["es-MX"]).toBe("https://shop.test/es-MX/products/alpha-hoodie");
  });
});
