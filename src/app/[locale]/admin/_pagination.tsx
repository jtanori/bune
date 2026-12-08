import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Button } from "@/components/ui/button";

// Route utilities, not surfaces: routes own query windows and footer decisions.
export const PAGE_SIZE = 25;
export type ListQuery = Record<string, string | string[] | undefined>;
/** Search boxes are literal substring searches, not SQL wildcard expressions. */
export function searchPattern(value: string): string {
  return `%${value.trim().replace(/[\\%_]/g, "\\$&")}%`;
}
export function pageNumber(value: string | string[] | undefined): number {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  return Number.isSafeInteger(page) && page <= 1_000_000 ? page : 1;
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
      {hasNext && (
        <Button asChild variant="outline" size="sm">
          <Link prefetch={false} href={pageHref(path, query, page + 1, key)} rel="next">
            {t("nextPage")}
          </Link>
        </Button>
      )}
    </nav>
  );
}
