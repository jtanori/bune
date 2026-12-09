import { describe, expect, it } from "vitest";
import {
  ATTRIBUTE_KEY_MAX_LENGTH,
  ATTRIBUTE_VALUE_MAX_LENGTH,
  CATALOG_SORTS,
  CATALOG_TYPES,
  SEARCH_QUERY_MAX_LENGTH,
  STOREFRONT_PAGE_SIZE,
  catalogPageHref,
  catalogResetHref,
  hasActiveCatalogFilters,
  normalizeInStock,
  normalizeProductType,
  normalizeSort,
  parseCatalogFilters,
  type CatalogQuery,
} from "@/modules/catalog/browse-filters";
import { MAX_PAGE, pageRange } from "@/lib/pagination";

describe("catalog filter parsing (ISS-190 SR-AC-04/05)", () => {
  it("defaults to the unfiltered first page", () => {
    const filters = parseCatalogFilters(undefined);
    expect(filters).toEqual({
      q: "",
      category: "",
      productType: null,
      inStock: false,
      sort: "featured",
      attributes: [],
      page: 1,
    });
    expect(hasActiveCatalogFilters(filters)).toBe(false);
    expect(STOREFRONT_PAGE_SIZE).toBe(24);
  });

  it("normalizes and trims the scalar filters", () => {
    const filters = parseCatalogFilters({
      q: "  wool  ",
      category: " apparel ",
      type: "physical",
      inStock: "1",
      sort: "price-asc",
      page: "3",
    });
    expect(filters.q).toBe("wool");
    expect(filters.category).toBe("apparel");
    expect(filters.productType).toBe("physical");
    expect(filters.inStock).toBe(true);
    expect(filters.sort).toBe("price-asc");
    expect(filters.page).toBe(3);
    expect(hasActiveCatalogFilters(filters)).toBe(true);
  });

  it("uses the last value of a repeated text parameter", () => {
    const filters = parseCatalogFilters({
      q: ["first", "second"],
      category: ["a", "b"],
      sort: ["price-asc", "price-desc"],
    });
    expect(filters.q).toBe("second");
    expect(filters.category).toBe("b");
    expect(filters.sort).toBe("price-desc");
  });

  it("rejects malformed, unsafe and repeated page values", () => {
    for (const page of ["0", "-1", "1.5", "abc", "", " 2", "2 ", "1e3", "+2", "²"]) {
      expect(parseCatalogFilters({ page }).page, page).toBe(1);
    }
    expect(parseCatalogFilters({ page: ["2", "3"] }).page).toBe(1);
    expect(parseCatalogFilters({ page: "9007199254740993" }).page).toBe(1);
  });

  it("clamps a valid page beyond the cap instead of restarting at page 1", () => {
    expect(parseCatalogFilters({ page: String(MAX_PAGE + 1) }).page).toBe(MAX_PAGE);
    expect(parseCatalogFilters({ page: "99999999999" }).page).toBe(MAX_PAGE);
  });

  it("whitelists sort values and falls back to featured", () => {
    expect(CATALOG_SORTS).toEqual(["featured", "newest", "price-asc", "price-desc"]);
    for (const sort of CATALOG_SORTS) {
      expect(normalizeSort(sort)).toBe(sort);
    }
    for (const sort of ["", "price", "PRICE-ASC", "createdAt", "1;drop table products"]) {
      expect(normalizeSort(sort), sort).toBe("featured");
    }
  });

  it("whitelists product types and falls back to no filter", () => {
    expect(CATALOG_TYPES).toEqual(["physical", "digital", "booking", "service"]);
    for (const type of CATALOG_TYPES) {
      expect(normalizeProductType(type)).toBe(type);
    }
    for (const type of ["", "Physical", "video", "all"]) {
      expect(normalizeProductType(type), type).toBeNull();
    }
  });

  it("treats only ?inStock=1 as the stock filter", () => {
    expect(normalizeInStock("1")).toBe(true);
    for (const value of [undefined, "", "0", "true", "yes", ["1", "0"]]) {
      expect(normalizeInStock(value as never)).toBe(false);
    }
  });

  it("caps q length", () => {
    const longQ = "a".repeat(SEARCH_QUERY_MAX_LENGTH + 50);
    expect(parseCatalogFilters({ q: longQ }).q).toHaveLength(SEARCH_QUERY_MAX_LENGTH);
  });

  it("rejects over-length attribute facets instead of truncating them", () => {
    // Truncation would send a prefix to an exact-match comparison against the
    // stored jsonb, so a product saved (legitimately) with a 129-character
    // value would no longer match its own facet. `UpdateProductSchema` bounds
    // neither key nor value length, so over-length input is dropped whole.
    const longKey = "k".repeat(ATTRIBUTE_KEY_MAX_LENGTH + 10);
    const longValue = "v".repeat(ATTRIBUTE_VALUE_MAX_LENGTH + 10);

    expect(parseCatalogFilters({ [`attr_${longKey}`]: "v" }).attributes).toEqual([]);
    expect(parseCatalogFilters({ attr_material: longValue }).attributes).toEqual([]);
    expect(parseCatalogFilters({ attr_material: longValue }).attributes).not.toContainEqual(
      expect.objectContaining({ value: longValue.slice(0, ATTRIBUTE_VALUE_MAX_LENGTH) }),
    );
  });

  it("keeps an at-limit attribute facet filterable", () => {
    const key = "k".repeat(ATTRIBUTE_KEY_MAX_LENGTH);
    const value = "v".repeat(ATTRIBUTE_VALUE_MAX_LENGTH);
    expect(parseCatalogFilters({ [`attr_${key}`]: value }).attributes).toEqual([{ key, value }]);
  });

  it("collects attr_* facets and drops empty ones", () => {
    const filters = parseCatalogFilters({
      attr_material: " Merino Wool ",
      attr_fit: "Regular",
      attr_empty: "   ",
      attr_: "orphan",
      q: "hoodie",
    });
    expect(filters.attributes).toEqual([
      { key: "material", value: "Merino Wool" },
      { key: "fit", value: "Regular" },
    ]);
  });

  it("does not treat a page beyond the end as an active filter", () => {
    expect(hasActiveCatalogFilters(parseCatalogFilters({ page: "9" }))).toBe(false);
  });

  it("accepts injection-shaped search terms without changing them", () => {
    const filters = parseCatalogFilters({ q: "' OR 1=1 --" });
    expect(filters.q).toBe("' OR 1=1 --");
    // Escaping happens at query time (`searchPattern`), not by mangling input.
    expect(filters.attributes).toEqual([]);
  });
});

describe("catalog page hrefs (ISS-190 SR-AC-05)", () => {
  const filters = parseCatalogFilters({
    q: "wool",
    category: "apparel",
    type: "physical",
    inStock: "1",
    sort: "price-asc",
    attr_material: "Merino Wool",
    attr_fit: "Regular",
  });

  it("preserves every filter and facet across pages", () => {
    const href = catalogPageHref("en", filters, 3);
    const url = new URL(href, "https://example.test");
    expect(url.pathname).toBe("/en/catalog");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "wool",
      category: "apparel",
      type: "physical",
      inStock: "1",
      sort: "price-asc",
      attr_material: "Merino Wool",
      attr_fit: "Regular",
      page: "3",
    });
  });

  it("omits page=1 and default sort so the canonical URL stays clean", () => {
    expect(catalogPageHref("en", parseCatalogFilters({}), 1)).toBe("/en/catalog");
    expect(catalogPageHref("es-MX", parseCatalogFilters({ q: "a b" }), 1)).toBe(
      "/es-MX/catalog?q=a+b",
    );
    expect(catalogPageHref("en", parseCatalogFilters({}), 2)).toBe("/en/catalog?page=2");
  });

  it("keeps explicit sort values and extras", () => {
    const href = catalogPageHref("en", parseCatalogFilters({ sort: "price-desc" }), 2, {
      preview: "1",
    });
    const params = new URL(href, "https://example.test").searchParams;
    expect(params.get("sort")).toBe("price-desc");
    expect(params.get("page")).toBe("2");
    expect(params.get("preview")).toBe("1");
  });

  it("resets to the bare locale catalog path", () => {
    expect(catalogResetHref("en")).toBe("/en/catalog");
    expect(catalogResetHref("es-MX")).toBe("/es-MX/catalog");
  });
});

describe("catalog range math (ISS-190 SR-AC-05/06)", () => {
  it("reports the visible window and next/previous", () => {
    expect(pageRange(1, 24, 50, 24)).toMatchObject({
      start: 1,
      end: 24,
      offset: 0,
      hasPrev: false,
      hasNext: true,
      outOfRange: false,
      atCap: false,
    });
    expect(pageRange(2, 24, 50, 24)).toMatchObject({
      start: 25,
      end: 48,
      hasPrev: true,
      hasNext: true,
    });
    expect(pageRange(3, 24, 50, 2)).toMatchObject({
      start: 49,
      end: 50,
      hasNext: false,
    });
  });

  it("flags a page past the end without inventing rows", () => {
    expect(pageRange(4, 24, 50, 0)).toMatchObject({
      start: 0,
      end: 72,
      hasNext: false,
      outOfRange: true,
      hasPrev: true,
    });
    // An empty catalog is not an out-of-range page.
    expect(pageRange(1, 24, 0, 0)).toMatchObject({ outOfRange: false, hasNext: false });
  });

  it("does not call the final page at the cap out of range", () => {
    expect(pageRange(MAX_PAGE, 24, 50, 24)).toMatchObject({ atCap: false, hasNext: false });
    // Rows remain beyond the cap: the footer must show the notice, not Next.
    expect(pageRange(MAX_PAGE, 24, MAX_PAGE * 24 + 1, 24)).toMatchObject({
      atCap: true,
      hasNext: true,
    });
  });
});

describe("catalog query typing", () => {
  it("accepts the Next.js searchParams shape", () => {
    const query: CatalogQuery = { q: "a", page: ["2"] };
    expect(parseCatalogFilters(query).page).toBe(1);
  });
});
