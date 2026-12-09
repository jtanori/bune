/**
 * Storefront catalog filter parsing (ISS-190 / #176).
 *
 * Pure module — no DB, no Next.js — so every normalization rule is unit-testable
 * and the route adapter that runs the query cannot invent a second policy.
 *
 * The rules, in one place:
 * - repeated values use the last value, matching native GET form submission;
 * - `sort` and `type` are whitelists; an unknown value falls back rather than
 *   erroring, so a stale bookmark still renders a page;
 * - `q` and `attr_*` are length-capped, never trusted for SQL shape (the query
 *   builder parameterizes and `searchPattern` escapes wildcards);
 * - `page` uses the shared bounded-page policy (`src/lib/pagination.ts`).
 */
import { pageNumber } from "@/lib/pagination";

export const CATALOG_SORTS = ["featured", "newest", "price-asc", "price-desc"] as const;
export type CatalogSort = (typeof CATALOG_SORTS)[number];

export const CATALOG_TYPES = ["physical", "digital", "booking", "service"] as const;
export type CatalogProductType = (typeof CATALOG_TYPES)[number];

/** Page size: 24 products = an even 3/4-column grid at every breakpoint. */
export const STOREFRONT_PAGE_SIZE = 24;

/** `q` longer than this is a mistake or an attack, not a search. */
export const SEARCH_QUERY_MAX_LENGTH = 100;
/**
 * Attribute keys are merchant-defined spec names, not free text.
 *
 * This is a *rejection* limit, not a truncation limit: `UpdateProductSchema`
 * stores attribute keys and values with no length bound, so a saved value can
 * legitimately be longer than this. Truncating it here would send a prefix to
 * the exact-match comparison in `browse.ts` and make a product unfindable by
 * its own facet. Over-length input is dropped instead, which leaves every
 * stored row filterable and never matches a wrong one.
 */
export const ATTRIBUTE_KEY_MAX_LENGTH = 64;
/** Attribute values mirror `products.attributes` string values (see above). */
export const ATTRIBUTE_VALUE_MAX_LENGTH = 128;

export interface AttributeFilter {
  key: string;
  value: string;
}

export interface CatalogFilters {
  /** Trimmed, capped, possibly empty. */
  q: string;
  /** Category slug, or empty for "all categories". */
  category: string;
  /** Whitelisted product type, or `null` for no type filter. */
  productType: CatalogProductType | null;
  /** `?inStock=1` — only products whose display variant has stock. */
  inStock: boolean;
  sort: CatalogSort;
  /** `?attr_<key>=<value>` facets, ANDed together. */
  attributes: AttributeFilter[];
  page: number;
}

export type CatalogSearchParams = Record<string, string | string[] | undefined>;

/** Route-level `searchParams` shape (Next.js hands repeated keys as arrays). */
export type CatalogQuery = Record<string, string | string[] | undefined>;

function lastScalar(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? (value.at(-1) ?? "") : (value ?? "");
  return raw.trim();
}

function clampLength(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

/**
 * `featured` is newest-first (ISS-190 decision 2): the catalog has no
 * merchandising data model, so "featured" is the default browse order and
 * `newest` is accepted as an explicit alias. Both use `idx_products_created_id`.
 */
export function normalizeSort(value: string | string[] | undefined): CatalogSort {
  const raw = lastScalar(value);
  if ((CATALOG_SORTS as readonly string[]).includes(raw)) return raw as CatalogSort;
  return "featured";
}

export function normalizeProductType(
  value: string | string[] | undefined,
): CatalogProductType | null {
  const raw = lastScalar(value);
  if ((CATALOG_TYPES as readonly string[]).includes(raw)) return raw as CatalogProductType;
  return null;
}

/** `?inStock=1` enables the filter; every other value (including `0`) does not. */
export function normalizeInStock(value: string | string[] | undefined): boolean {
  return lastScalar(value) === "1";
}

export function parseCatalogFilters(searchParams: CatalogSearchParams | undefined): CatalogFilters {
  const params = searchParams ?? {};

  const q = clampLength(lastScalar(params.q), SEARCH_QUERY_MAX_LENGTH);
  const category = clampLength(lastScalar(params.category), 255);
  const productType = normalizeProductType(params.type);
  const inStock = normalizeInStock(params.inStock);
  const sort = normalizeSort(params.sort);
  const page = pageNumber(params.page);

  const attributes: AttributeFilter[] = [];
  for (const [rawKey, rawValue] of Object.entries(params)) {
    if (!rawKey.startsWith("attr_") || rawKey.length <= "attr_".length) continue;
    const key = rawKey.slice("attr_".length).trim();
    const value = lastScalar(rawValue);
    // Reject, never truncate: a clamped key or value would be compared as an
    // exact match against the stored jsonb and silently match nothing. See
    // ATTRIBUTE_KEY_MAX_LENGTH.
    if (key === "" || key.length > ATTRIBUTE_KEY_MAX_LENGTH) continue;
    if (value === "" || value.length > ATTRIBUTE_VALUE_MAX_LENGTH) continue;
    attributes.push({ key, value });
  }

  return { q, category, productType, inStock, sort, attributes, page };
}

/**
 * True when any narrowing filter is active. Drives the two honest empty states:
 * "your filters matched nothing" (fixable by clearing them) is a different
 * truth from "the catalog has no products" (fixable only by the store).
 *
 * `page` is deliberately excluded: paging past the end is not a filter.
 */
export function hasActiveCatalogFilters(filters: CatalogFilters): boolean {
  return (
    filters.q !== "" ||
    filters.category !== "" ||
    filters.productType !== null ||
    filters.inStock ||
    filters.attributes.length > 0
  );
}

/**
 * Serializes a catalog page link, preserving filters and every `attr_*` facet.
 * `page=1` is omitted so the canonical, unfiltered catalog URL stays clean.
 */
export function catalogPageHref(
  locale: string,
  filters: CatalogFilters,
  page: number,
  extra: Record<string, string> = {},
): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.category) params.set("category", filters.category);
  if (filters.productType) params.set("type", filters.productType);
  if (filters.inStock) params.set("inStock", "1");
  if (filters.sort !== "featured") params.set("sort", filters.sort);
  for (const [key, value] of Object.entries(extra)) {
    if (value) params.set(key, value);
  }
  for (const facet of filters.attributes) params.set(`attr_${facet.key}`, facet.value);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/${locale}/catalog?${query}` : `/${locale}/catalog`;
}

/** The unfiltered canonical catalog path (used by the clear-filters action). */
export function catalogResetHref(locale: string): string {
  return `/${locale}/catalog`;
}
