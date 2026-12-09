import { routing } from "@/i18n/routing";

/**
 * Headless/API transport configuration (ISS-119, ADR-031).
 *
 * Kept out of `store.config.ts` on purpose: that module is imported by client
 * components, where non-`NEXT_PUBLIC_*` environment variables are not inlined.
 * These helpers are read by the Edge middleware and by server route handlers
 * only, so the env values are always authoritative.
 */

const CORS_ALLOWED_METHODS = "GET,POST,PATCH,DELETE,OPTIONS";
const CORS_ALLOWED_HEADERS = "Authorization,Content-Type,X-Cart-Id,Idempotency-Key";
const CORS_EXPOSED_HEADERS = "X-Cart-Id";

function parseOriginList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function getCorsAllowedOrigins(): string[] {
  return parseOriginList(process.env.CORS_ALLOWED_ORIGINS);
}

export function isCorsAllowlistConfigured(): boolean {
  return getCorsAllowedOrigins().length > 0;
}

export function isCorsOriginAllowed(origin: string | null | undefined): boolean {
  if (!origin) return false;
  return getCorsAllowedOrigins().includes(origin);
}

export function isHeadlessStorefrontOnly(): boolean {
  return process.env.HEADLESS_STOREFRONT_ONLY === "true";
}

/**
 * `/spec` and `/spec/agent` are public by default. Production deployments that
 * do not want to advertise their API surface should set
 * `SPEC_PUBLIC_ENABLED=false`; the endpoints then require an admin Bearer token.
 */
export function isSpecPublicEnabled(): boolean {
  return process.env.SPEC_PUBLIC_ENABLED !== "false";
}

export function isApiOrSpecPath(pathname: string): boolean {
  return (
    pathname === "/api/v1" ||
    pathname.startsWith("/api/v1/") ||
    pathname === "/spec" ||
    pathname.startsWith("/spec/")
  );
}

/**
 * Paths that survive `HEADLESS_STOREFRONT_ONLY=true`: the admin UI, its login
 * page, the versioned API, and the self-describing spec. Everything else is a
 * storefront page and returns 404.
 */
export function isStorefrontPath(pathname: string): boolean {
  const segments = pathname
    .split("?")[0]!
    .split("/")
    .filter((segment) => segment.length > 0);

  const first = segments[0];
  const withoutLocale =
    first && (routing.locales as readonly string[]).includes(first) ? segments.slice(1) : segments;
  const root = withoutLocale[0] ?? "";

  if (root === "api" || root === "spec" || root === "_next" || root === "_vercel") {
    return false;
  }
  if (root === "admin" || root === "login" || root === "owner-setup") {
    return false;
  }
  // The emailed verification link must still render in an API-only deployment;
  // confirmation stays a POST, so a link prefetch cannot mutate the account.
  if (root === "account" && withoutLocale[1] === "verify-email") {
    return false;
  }
  return true;
}

export function corsResponseHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = { Vary: "Origin" };
  if (origin && isCorsOriginAllowed(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Credentials"] = "true";
    headers["Access-Control-Expose-Headers"] = CORS_EXPOSED_HEADERS;
  }
  return headers;
}

export function corsPreflightHeaders(origin: string): Record<string, string> {
  return {
    ...corsResponseHeaders(origin),
    "Access-Control-Allow-Methods": CORS_ALLOWED_METHODS,
    "Access-Control-Allow-Headers": CORS_ALLOWED_HEADERS,
    "Access-Control-Max-Age": "600",
  };
}
