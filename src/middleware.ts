import createMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";
import { routing } from "./i18n/routing";
import {
  corsPreflightHeaders,
  corsResponseHeaders,
  isApiOrSpecPath,
  isCorsAllowlistConfigured,
  isCorsOriginAllowed,
  isHeadlessStorefrontOnly,
  isStorefrontPath,
} from "./config/headless";
import {
  isMaintenanceBypassedPath,
  isMaintenanceMode,
  isMaintenancePausedPath,
  MAINTENANCE_HTML,
} from "./config/maintenance";

const intlMiddleware = createMiddleware(routing);

const MAINTENANCE_HEADERS = {
  "Retry-After": "3600",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
};

function maintenancePageResponse(): NextResponse {
  return new NextResponse(MAINTENANCE_HTML, {
    status: 503,
    headers: { ...MAINTENANCE_HEADERS, "Content-Type": "text/html; charset=utf-8" },
  });
}

function maintenanceApiResponse(code: string): NextResponse {
  return NextResponse.json(
    {
      error: {
        code,
        message: "Service temporarily unavailable for maintenance",
      },
    },
    { status: 503, headers: MAINTENANCE_HEADERS },
  );
}

function corsDeniedResponse(): NextResponse {
  return NextResponse.json(
    { error: { code: "cors_origin_denied", message: "Origin is not allowlisted" } },
    { status: 403, headers: { Vary: "Origin" } },
  );
}

function handleApiCors(request: NextRequest): NextResponse {
  const origin = request.headers.get("origin");
  const allowlistConfigured = isCorsAllowlistConfigured();
  const originDenied = Boolean(origin) && allowlistConfigured && !isCorsOriginAllowed(origin);

  if (request.method === "OPTIONS") {
    if (originDenied) return corsDeniedResponse();
    const headers =
      origin && isCorsOriginAllowed(origin) ? corsPreflightHeaders(origin) : { Vary: "Origin" };
    return new NextResponse(null, { status: 204, headers });
  }

  if (originDenied) return corsDeniedResponse();

  const response = NextResponse.next();
  for (const [key, value] of Object.entries(corsResponseHeaders(origin))) {
    response.headers.set(key, value);
  }
  return response;
}

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Maintenance window: storefront + storefront APIs return 503; admin,
  // login, health, readiness, spec, internals, and static assets stay up.
  if (isMaintenanceMode()) {
    if (isMaintenancePausedPath(pathname)) return maintenanceApiResponse("jobs_paused");
    if (!isMaintenanceBypassedPath(pathname)) {
      return pathname.startsWith("/api/")
        ? maintenanceApiResponse("maintenance_mode")
        : maintenancePageResponse();
    }
  }

  // API + spec surface: CORS, never the locale middleware.
  if (pathname.startsWith("/api") || pathname === "/spec" || pathname.startsWith("/spec/")) {
    return isApiOrSpecPath(pathname) ? handleApiCors(request) : NextResponse.next();
  }

  // Optional API-only deployment: storefront pages 404, admin/login/API/spec stay.
  if (isHeadlessStorefrontOnly() && isStorefrontPath(pathname)) {
    return new NextResponse("Not Found", { status: 404 });
  }

  return intlMiddleware(request);
}

export const config = {
  // Include /api so the CORS branch runs; /_next, /_vercel and static files are skipped.
  matcher: ["/((?!_next|_vercel|.*\\..*).*)"],
};
