/**
 * Shared bounded-page policy (ISS-190 / #176, extends ISS-217 / ADR-039).
 *
 * Every list route in this repository pages by offset with a hard cap. The
 * policy is one policy, so it lives here once and both the admin lists and the
 * storefront catalog import it. The admin footer stays admin-specific (it
 * speaks the `Admin` message namespace); the catalog footer stays route-owned.
 * What must never be duplicated is the *rules*: what counts as a valid page,
 * how a search string becomes a literal LIKE pattern, and what a serialized
 * page link preserves.
 *
 * Pure module: no database, no Next.js, no translations. Unit-tested directly.
 */

/**
 * Deep-offset bound (ADR-039). With the browse indexes, a page at this cap
 * walks at most ~1,000,000 index entries — a measured worst case of 150 ms
 * locally on the admin lists (budget: 250 ms). Page input beyond the cap is
 * clamped and the footer shows a visible notice; older rows stay reachable
 * through search and filters, never silently cut.
 */
export const MAX_PAGE = 40_000;

export type ListQuery = Record<string, string | string[] | undefined>;

/**
 * Parses a raw `page` query value.
 *
 * - absent, malformed, unsafe (> Number.MAX_SAFE_INTEGER), `0`, negative,
 *   fractional or repeated (anything that is not a single string) → 1
 * - valid but beyond the cap → clamped to `MAX_PAGE`, so the caller can show
 *   the cap notice instead of silently restarting at page 1
 */
export function pageNumber(value: string | string[] | undefined): number {
  if (typeof value !== "string" || !/^[1-9]\d*$/.test(value)) return 1;
  const page = Number(value);
  if (!Number.isSafeInteger(page)) return 1;
  return Math.min(page, MAX_PAGE);
}

/**
 * Escapes a user search term for a literal `ILIKE` substring match.
 *
 * `searchPattern` is passed to a `ILIKE`/`LIKE` clause that must NOT treat the
 * visitor's `%` or `_` as wildcards, and must not let a trailing backslash
 * escape the closing quote. Backslash is the escape character in PostgreSQL
 * `LIKE` patterns, so it is escaped first and the result is wrapped in `%`.
 */
export function searchPattern(value: string): string {
  return `%${value.trim().replace(/[\\%_]/g, "\\$&")}%`;
}

/**
 * Serializes a link that preserves the current list query and sets a page.
 *
 * Repeated (`string[]`) values are dropped: the storefront and admin lists both
 * read the last scalar value and treat repeated keys as malformed input, so
 * carrying them forward would resurrect values the parser already rejected.
 * `pageKey` lets a route page a secondary list (`bookings_page`) without
 * clobbering the primary one.
 */
export function pageHref(path: string, query: ListQuery, page: number, key = "page") {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (typeof value === "string" && value && name !== "error" && name !== "updated")
      params.set(name, value);
  }
  params.set(key, String(page));
  return `${path}?${params}`;
}

export interface PageRange {
  /** 1-based index of the first row on the page. */
  start: number;
  /** 1-based index of the last row on the page. */
  end: number;
  /** Rows before this page (the offset). */
  offset: number;
  hasPrev: boolean;
  hasNext: boolean;
  /** True when the page exists numerically but holds no rows. */
  outOfRange: boolean;
  /** True when the request was clamped at `MAX_PAGE` and more rows exist. */
  atCap: boolean;
}

/**
 * Computes the page window for a bounded offset page.
 *
 * `outOfRange` is the honest state for a page beyond the result set: the total
 * is real, the rows are not. `atCap` mirrors the footer rule — at the deepest
 * allowed page with rows remaining, the caller shows the policy notice instead
 * of a Next link, because the next page would be silently unreachable.
 */
export function pageRange(
  page: number,
  pageSize: number,
  totalCount: number,
  rowCount: number,
): PageRange {
  const offset = (page - 1) * pageSize;
  const hasNext = offset + rowCount < totalCount;
  return {
    start: rowCount === 0 ? 0 : offset + 1,
    end: offset + rowCount,
    offset,
    hasPrev: page > 1,
    hasNext,
    outOfRange: totalCount > 0 && rowCount === 0,
    atCap: page >= MAX_PAGE && hasNext,
  };
}
