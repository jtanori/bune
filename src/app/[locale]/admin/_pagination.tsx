import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";

// Route utilities, not surfaces: routes own query windows and footer decisions.
export const PAGE_SIZE = 25;
/**
 * Deep-offset bound (ISS-217 / #144, ADR-039). With the browse-list indexes
 * from drizzle/0011, a page at this cap walks at most ~1,000,000 index
 * entries — a measured worst case of 150 ms locally (budget: 250 ms). Page
 * input beyond the cap is clamped and the footer shows a visible notice;
 * older rows stay reachable through search and filters, never silently cut.
 */
export const MAX_PAGE = 40_000;
export type ListQuery = Record<string, string | string[] | undefined>;
/** Search boxes are literal substring searches, not SQL wildcard expressions. */
export function searchPattern(value: string): string {
  return `%${value.trim().replace(/[\\%_]/g, "\\$&")}%`;
}
export function pageNumber(value: string | string[] | undefined): number {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  if (!Number.isSafeInteger(page)) return 1;
  // Valid but deeper than the bound: clamp to the deepest allowed page so the
  // cap notice is visible instead of silently restarting at page 1.
  return Math.min(page, MAX_PAGE);
}
export function pageHref(path: string, query: ListQuery, page: number, key = "page") {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (typeof value === "string" && value && name !== "error" && name !== "updated")
      params.set(name, value);
  }
  params.set(key, String(page));
  return `${path}?${params}`;
}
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
