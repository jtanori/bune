/**
 * Route-owned catalog adapter (PAGES_SPEC §3.2, ISS-190 / #176).
 *
 * Thin on purpose: parse the query string once, hand the typed filters to the
 * catalog module, and project the page into the shape the screen and the card
 * slots already expect. No filtering, sorting or paging happens here — all
 * three are SQL predicates now, so the route cannot load a row it will not
 * render and `totalCount` is the database's count rather than an array length.
 */
import { loadCatalogPage, type CatalogPageResult } from "@/modules/catalog/browse";
import {
  STOREFRONT_PAGE_SIZE,
  parseCatalogFilters,
  type CatalogFilters,
} from "@/modules/catalog/browse-filters";
import { pageRange, type PageRange } from "@/lib/pagination";

export type { CatalogSearchParams } from "@/modules/catalog/browse-filters";

export interface CatalogPageData extends CatalogPageResult {
  filters: CatalogFilters;
  pageSize: number;
  range: PageRange;
}

export async function loadCatalogData(
  searchParamsObj: Record<string, string | string[] | undefined>,
): Promise<CatalogPageData> {
  const filters = parseCatalogFilters(searchParamsObj);
  const page = await loadCatalogPage({ ...filters, pageSize: STOREFRONT_PAGE_SIZE });
  return {
    ...page,
    filters,
    pageSize: STOREFRONT_PAGE_SIZE,
    range: pageRange(filters.page, STOREFRONT_PAGE_SIZE, page.totalCount, page.rows.length),
  };
}
