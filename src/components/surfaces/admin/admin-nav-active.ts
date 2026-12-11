/**
 * Active navigation matching for the admin shell (ISS-215).
 *
 * The layout reads the request pathname from the `x-pathname` header set by
 * middleware and passes it to the server-rendered shell. Keeping this pure
 * avoids a client boundary, a router provider, and a second source of truth.
 */

/** Strip query/hash, normalize trailing slashes, and keep a leading slash. */
export function normalizeNavPath(path: string): string {
  const withoutQuery = path.split("?")[0]?.split("#")[0] ?? "";
  const trimmed = withoutQuery.replace(/\/+$/, "");
  return trimmed.length > 0 ? trimmed : "/";
}

/**
 * A nav item is active on its exact path or a child path. The dashboard
 * (`…/admin`) is exact-only so it is not current on every admin child route.
 */
export function isNavItemActive(pathname: string, href: string): boolean {
  const path = normalizeNavPath(pathname);
  const target = normalizeNavPath(href);
  if (path === target) return true;
  // `/en/admin`, `/es-MX/admin`, … are dashboards, not section prefixes.
  if (/\/admin$/.test(target)) return false;
  return path.startsWith(`${target}/`);
}

/**
 * Pick the single most specific active href. On `/admin/products/new`, both
 * Products and + New Product match; the longer href must win so the shell
 * renders exactly one `aria-current="page"`.
 */
export function selectCurrentNavHref(
  pathname: string,
  hrefs: readonly string[],
): string | undefined {
  const matches = Array.from(new Set(hrefs)).filter((href) =>
    isNavItemActive(pathname, href),
  );
  if (matches.length === 0) return undefined;
  return matches.sort(
    (a, b) => normalizeNavPath(b).length - normalizeNavPath(a).length,
  )[0];
}
