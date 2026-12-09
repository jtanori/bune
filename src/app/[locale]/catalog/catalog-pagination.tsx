import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { MAX_PAGE, type PageRange } from "@/lib/pagination";
import { catalogPageHref, type CatalogFilters } from "@/modules/catalog/browse-filters";

/**
 * Storefront catalog footer (ISS-190 / #176).
 *
 * Route-owned and deliberately not a design-system component: it is a query
 * window, exactly like the admin footer, and the two differ in policy
 * (24-row storefront pages and filter-preserving links vs. 25-row admin lists
 * and admin message keys). What they share — the cap, the page parser, the
 * literal-search escape — lives in `src/lib/pagination.ts`; what they do not
 * share stays in each route. No second `Pagination` atom is added.
 */
export async function CatalogPagination({
  locale,
  filters,
  range,
  totalCount,
}: {
  locale: string;
  filters: CatalogFilters;
  range: PageRange;
  totalCount: number;
}) {
  const t = await getTranslations({ locale, namespace: "Catalog" });
  const href = (page: number) => catalogPageHref(locale, filters, page);

  // Past the end the footer still has to offer a way back: a screen override
  // may discard the route body, and with it the out-of-range EmptyState. Only
  // "previous" is rendered there — the page does not exist, so there is no
  // number to print and nothing honest to link forward to. The EmptyState's
  // "Back to the first page" handles the same trip in the default rendering;
  // this is a differently-worded control, so screen readers never meet two
  // identically-named links.
  if (range.outOfRange) {
    return (
      <nav
        aria-label={t("pagination")}
        className="mx-auto mt-10 flex max-w-page flex-wrap items-center gap-3 border-t border-border px-4 pt-6 sm:px-6 lg:px-8"
        data-testid="catalog-pagination"
      >
        <Button asChild variant="outline" size="sm">
          <Link prefetch={false} href={href(filters.page - 1)} rel="prev">
            {t("previousPage")}
          </Link>
        </Button>
      </nav>
    );
  }

  return (
    <nav
      aria-label={t("pagination")}
      // Self-contained page width: the footer is rendered as a sibling of the
      // themeable screen, not inside its container.
      className="mx-auto mt-10 flex max-w-page flex-wrap items-center gap-3 border-t border-border px-4 pt-6 sm:px-6 lg:px-8"
      data-testid="catalog-pagination"
    >
      {range.hasPrev && (
        <Button asChild variant="outline" size="sm">
          <Link prefetch={false} href={href(filters.page - 1)} rel="prev">
            {t("previousPage")}
          </Link>
        </Button>
      )}
      <span className="text-xs text-fg-muted" data-testid="catalog-page-number">
        {t("pageNumber", { page: filters.page })}
      </span>
      {range.atCap ? (
        // Visible policy restriction (ADR-039): deeper pages are refused, not
        // silently dropped — the notice points at the filters that still reach
        // every older row.
        <span role="status" className="text-xs text-fg-muted" data-testid="catalog-pagination-cap">
          {t("paginationCap", { max: MAX_PAGE.toLocaleString(locale) })}
        </span>
      ) : (
        range.hasNext && (
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href={href(filters.page + 1)} rel="next">
              {t("nextPage")}
            </Link>
          </Button>
        )
      )}
      {/* No Next link is rendered at the cap; the notice above replaces it and
          the filters remain the way to reach older rows (ADR-039). */}
    </nav>
  );
}
