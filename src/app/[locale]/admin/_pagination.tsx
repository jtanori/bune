import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";
import { MAX_PAGE, pageHref, type ListQuery } from "@/lib/pagination";

// Route utilities, not surfaces: routes own query windows and footer decisions.
// The shared rules (MAX_PAGE, pageNumber, searchPattern, pageHref) live in
// `src/lib/pagination.ts` (ISS-190 / #176) and are re-exported here so every
// admin call site — and `tests/unit/admin-list-pagination.test.tsx` — keeps its
// existing import path. Only the footer below is admin-specific.
export { MAX_PAGE, pageHref, pageNumber, searchPattern, type ListQuery } from "@/lib/pagination";

export const PAGE_SIZE = 25;

export async function paginationFooter(
  locale: string,
  path: string,
  query: ListQuery,
  page: number,
  hasNext: boolean,
  key = "page",
  label?: string,
) {
  const t = await getTranslations({ locale, namespace: "Admin" });
  return (
    <nav
      aria-label={label ?? t("pagination")}
      className="flex items-center gap-3"
      data-testid={`pagination-${key}`}
    >
      {page > 1 && (
        <Button asChild variant="outline" size="sm">
          <Link prefetch={false} href={pageHref(path, query, page - 1, key)} rel="prev">
            {t("previousPage")}
          </Link>
        </Button>
      )}
      <span className="text-xs text-fg-muted">{t("pageNumber", { page })}</span>
      {page >= MAX_PAGE && hasNext ? (
        // Visible policy restriction (ADR-039): deeper pages are refused, not
        // silently dropped — the notice points at the filters that still reach
        // every older row.
        <span role="status" className="text-xs text-fg-muted" data-testid={`pagination-cap-${key}`}>
          {t("paginationCap", { max: MAX_PAGE.toLocaleString(locale) })}
        </span>
      ) : (
        hasNext && (
          <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href={pageHref(path, query, page + 1, key)} rel="next">
              {t("nextPage")}
            </Link>
          </Button>
        )
      )}
    </nav>
  );
}
