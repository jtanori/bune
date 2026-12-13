/**
 * Storefront catalog reads (ISS-190 / #176).
 *
 * The browse route used to read every product, then loop per row for variants
 * and per variant for inventory — an N+1 that grew with the catalog. Everything
 * here is a constant number of statements regardless of how many products
 * exist:
 *
 * | Call                  | Statements                                   |
 * | --------------------- | -------------------------------------------- |
 * | `loadCatalogPage`     | 2 (count + rows), + 1 for the category list  |
 * | `loadFeaturedProducts`| 1 (ranked by saving, including cover)         |
 *
 * Display variant (decision 5): the first variant ordered by
 * `is_active DESC, created_at ASC, id ASC`. Catalog prefers active, but a product
 * whose variants are all inactive still renders with that variant's
 * price/stock rather than vanishing or showing `0`. PDP deliberately keeps
 * every variant; inactive-variant correctness is ISS-192.
 *
 * Filtering, sorting, counting and paging are SQL predicates — the route never
 * loads a row it does not render, and `totalCount` is the database's count, not
 * an array length.
 */
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { db as defaultDb, type Database } from "@/infrastructure/db/client";
import { categories, products } from "@/infrastructure/db/schema";
import type { CurrencyCode } from "@/modules/pricing/types";
import {
  STOREFRONT_PAGE_SIZE,
  hasActiveCatalogFilters,
  type CatalogFilters,
} from "./browse-filters";
import { searchPattern } from "@/lib/pagination";
import { displayVariantLateral, productCoverLateral } from "./product-display";
import { productImagePublicPath } from "./image-upload";

/** One rendered catalog row: product identity + display-variant money/stock. */
export interface CatalogRow {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  productType: string;
  categorySlug: string;
  hasDisplayVariant: boolean;
  thumbnailUrl: string | null;
  thumbnailAlt: string | null;
  priceInCents: number;
  currency: CurrencyCode;
  compareAtPriceInCents: number | null;
  availableStock: number;
}

export interface CatalogPageResult {
  rows: CatalogRow[];
  totalCount: number;
  /** Every category, deterministically ordered, for the filter select. */
  categories: Array<{ id: string; slug: string; name: string }>;
  hasActiveFilters: boolean;
}

export interface CatalogPageQuery extends CatalogFilters {
  pageSize?: number;
}

/** Predicates shared by the row query and the count query. */
function filterConditions(filters: CatalogFilters): SQL[] {
  const conditions: SQL[] = [eq(products.isArchived, false)];

  if (filters.q) {
    const pattern = searchPattern(filters.q);
    conditions.push(or(ilike(products.title, pattern), ilike(products.description, pattern))!);
  }
  if (filters.category) {
    conditions.push(eq(categories.slug, filters.category));
  }
  if (filters.productType) {
    conditions.push(eq(products.productType, filters.productType));
  }
  for (const facet of filters.attributes) {
    // Case-insensitive equality on the jsonb value: `lower(attributes ->> key)`.
    conditions.push(sql`lower(${products.attributes} ->> ${facet.key}) = lower(${facet.value})`);
  }
  return conditions;
}

/**
 * Counts matching products. The display-variant lateral is joined only when
 * the stock filter needs it: a sort never changes the total, and an unused
 * lateral is a per-row subplan for nothing.
 */
async function countCatalogProducts(db: Database, filters: CatalogFilters): Promise<number> {
  const conditions = filterConditions(filters);

  if (filters.inStock) {
    const displayVariant = displayVariantLateral(db);
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(products)
      .leftJoin(categories, eq(categories.id, products.categoryId))
      .leftJoinLateral(displayVariant, sql`true`)
      .where(and(...conditions, sql`coalesce(${displayVariant.availableStock}, 0) > 0`));
    return Number(row?.count ?? 0);
  }

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(products)
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .where(and(...conditions));
  return Number(row?.count ?? 0);
}

function orderFor(
  sort: CatalogFilters["sort"],
  displayVariant: ReturnType<typeof displayVariantLateral>,
) {
  switch (sort) {
    case "price-asc":
      // `id` tie-break keeps equal prices deterministic across pages.
      return [sql`${displayVariant.priceInCents} asc nulls last`, asc(products.id)];
    case "price-desc":
      return [sql`${displayVariant.priceInCents} desc nulls last`, asc(products.id)];
    // `featured` is newest-first (decision 2) and `newest` is its alias.
    case "newest":
    case "featured":
    default:
      return [desc(products.createdAt), desc(products.id)];
  }
}

/**
 * Loads one catalog page plus its honest total.
 *
 * Two statements for the products (count + page) and one for the category
 * filter list — constant, whatever the catalog size.
 */
export async function loadCatalogPage(
  filters: CatalogPageQuery,
  db: Database = defaultDb,
): Promise<CatalogPageResult> {
  const pageSize = filters.pageSize ?? STOREFRONT_PAGE_SIZE;
  const offset = (filters.page - 1) * pageSize;

  const [totalCount, categoryRows] = await Promise.all([
    countCatalogProducts(db, filters),
    db
      .select({ id: categories.id, slug: categories.slug, name: categories.name })
      .from(categories)
      .orderBy(asc(categories.sortOrder), asc(categories.name)),
  ]);

  // Out-of-range pages still render their honest total; skip the row query
  // instead of asking the database for a page it does not have.
  if (offset >= totalCount) {
    return {
      rows: [],
      totalCount,
      categories: categoryRows,
      hasActiveFilters: hasActiveCatalogFilters(filters),
    };
  }

  // Two stages, one statement: pick the page's row ids first, then project the
  // display variant for exactly those rows.
  //
  // A single-stage `left join lateral` with `limit/offset` correlates the
  // display-variant probe for every row the *sort* walks past, not just the
  // page — measured at 39.8 ms for offset 9,480 versus 4.0 ms for this shape on
  // the 10k seed (scripts/bench/storefront-catalog.ts). The predicate order is
  // the whole optimisation: filter and sort first, probe second.
  const displayVariant = displayVariantLateral(db);
  // `inStock` and `price-*` need the display variant *inside* the first stage —
  // as a predicate and as a sort key respectively. The default order needs
  // neither, so its page-id scan stays a plain index walk with no probe.
  const needsDisplayVariant = filters.inStock || filters.sort.startsWith("price");
  const conditions = and(
    ...filterConditions(filters),
    ...(filters.inStock ? [sql`coalesce(${displayVariant.availableStock}, 0) > 0`] : []),
  );
  const ordering = orderFor(filters.sort, displayVariant);

  const pageIds = needsDisplayVariant
    ? db
        .select({ id: products.id })
        .from(products)
        .leftJoin(categories, eq(categories.id, products.categoryId))
        .leftJoinLateral(displayVariant, sql`true`)
        .where(conditions)
        .orderBy(...ordering)
        .limit(pageSize)
        .offset(offset)
        .as("page_ids")
    : db
        .select({ id: products.id })
        .from(products)
        .leftJoin(categories, eq(categories.id, products.categoryId))
        .where(conditions)
        .orderBy(...ordering)
        .limit(pageSize)
        .offset(offset)
        .as("page_ids");

  const cover = productCoverLateral(db);
  const rows = await db
    .select({
      id: products.id,
      imageId: cover.id,
      thumbnailAlt: cover.alt,
      slug: products.slug,
      title: products.title,
      description: products.description,
      productType: products.productType,
      categorySlug: categories.slug,
      priceInCents: displayVariant.priceInCents,
      currency: displayVariant.currency,
      compareAtPriceInCents: displayVariant.compareAtPriceInCents,
      availableStock: displayVariant.availableStock,
    })
    // `categorical order by` would be wrong here: `pageIds` sits on the
    // non-preserving side of the join, so the page order is restored explicitly.
    .from(pageIds)
    .innerJoin(products, eq(products.id, pageIds.id))
    .leftJoin(categories, eq(categories.id, products.categoryId))
    .leftJoinLateral(displayVariant, sql`true`)
    .leftJoinLateral(cover, sql`true`)
    .orderBy(...orderFor(filters.sort, displayVariant));

  return {
    rows: rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      productType: row.productType,
      categorySlug: row.categorySlug ?? "",
      hasDisplayVariant: row.priceInCents !== null,
      thumbnailUrl: row.imageId ? productImagePublicPath(row.id, row.imageId) : null,
      thumbnailAlt: row.thumbnailAlt,
      priceInCents: row.priceInCents ?? 0,
      currency: (row.currency ?? "USD") as CurrencyCode,
      compareAtPriceInCents: row.compareAtPriceInCents ?? null,
      availableStock: Number(row.availableStock ?? 0),
    })),
    totalCount,
    categories: categoryRows,
    hasActiveFilters: hasActiveCatalogFilters(filters),
  };
}

// Existing catalog consumers and the query-count benchmark import this entry point.
export { loadFeaturedProducts, type FeaturedProduct } from "./featured";
