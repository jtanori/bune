/**
 * Canonical site base URL (no trailing slash).
 *
 * Single source of truth for absolute URLs across metadata, sitemap, robots,
 * JSON-LD, and checkout redirects (ISS-114, SEO-AC-06). Reads `APP_URL` first,
 * then `NEXT_PUBLIC_APP_URL`, falling back to the local dev origin.
 */
export function siteUrl(): string {
  const configured = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;
  return (configured || "http://localhost:3000").replace(/\/+$/, "");
}

/**
 * Absolute URL for a root-relative path, e.g. `/en/products/foo`.
 * Already-absolute `http(s)://` URLs (e.g. MinIO-served product images) pass
 * through unchanged.
 */
export function absoluteUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const base = siteUrl();
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalized}`;
}
