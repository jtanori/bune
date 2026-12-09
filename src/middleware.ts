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

function requestIdFor(request: NextRequest): string {
  return request.headers.get("x-request-id")?.trim() || crypto.randomUUID();
}

function withRequestId(response: NextResponse, requestId: string): NextResponse {
  response.headers.set("x-request-id", requestId);
  return response;
}

function forwardedRequestHeaders(request: NextRequest, requestId: string): Headers {
  const headers = new Headers(request.headers);
  headers.set("x-request-id", requestId);
  return headers;
}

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

function handleApiCors(request: NextRequest, requestId: string): NextResponse {
  const origin = request.headers.get("origin");
  const allowlistConfigured = isCorsAllowlistConfigured();
  const originDenied = Boolean(origin) && allowlistConfigured && !isCorsOriginAllowed(origin);

  if (request.method === "OPTIONS") {
    if (originDenied) return withRequestId(corsDeniedResponse(), requestId);
    const headers =
      origin && isCorsOriginAllowed(origin) ? corsPreflightHeaders(origin) : { Vary: "Origin" };
    return withRequestId(new NextResponse(null, { status: 204, headers }), requestId);
  }

  if (originDenied) return withRequestId(corsDeniedResponse(), requestId);

  const response = NextResponse.next({
    request: { headers: forwardedRequestHeaders(request, requestId) },
  });
  for (const [key, value] of Object.entries(corsResponseHeaders(origin))) {
    response.headers.set(key, value);
  }
  return withRequestId(response, requestId);
}

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestId = requestIdFor(request);

  // Maintenance window: storefront + storefront APIs return 503; admin,
  // login, health, readiness, spec, internals, and static assets stay up.
  if (isMaintenanceMode()) {
    if (isMaintenancePausedPath(pathname)) {
      return withRequestId(maintenanceApiResponse("jobs_paused"), requestId);
    }
    if (!isMaintenanceBypassedPath(pathname)) {
      return pathname.startsWith("/api/")
        ? withRequestId(maintenanceApiResponse("maintenance_mode"), requestId)
        : withRequestId(maintenancePageResponse(), requestId);
    }
  }

  // API + spec surface: CORS, never the locale middleware.
  if (pathname.startsWith("/api") || pathname === "/spec" || pathname.startsWith("/spec/")) {
    return isApiOrSpecPath(pathname)
      ? handleApiCors(request, requestId)
      : withRequestId(
          NextResponse.next({ request: { headers: forwardedRequestHeaders(request, requestId) } }),
          requestId,
        );
  }

  // Optional API-only deployment: storefront pages 404, admin/login/API/spec stay.
  if (isHeadlessStorefrontOnly() && isStorefrontPath(pathname)) {
    return withRequestId(new NextResponse("Not Found", { status: 404 }), requestId);
  }

  return withRequestId(intlMiddleware(request), requestId);
}

export const config = {
  // Include /api so the CORS branch runs; /_next, /_vercel and static files are skipped.
  matcher: ["/((?!_next|_vercel|.*\\..*).*)"],
};
