import createMiddleware from "next-intl/middleware";
import { NextRequest, NextResponse } from "next/server";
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
  isDatabaseFreeStatusPath,
  isMaintenanceBypassedPath,
  isMaintenanceMode,
  isMaintenancePausedPath,
  MAINTENANCE_HTML,
} from "./config/maintenance";
import {
  buildContentSecurityPolicy,
  createNonce,
  type CspPolicy,
} from "@/infrastructure/security/csp";

const intlMiddleware = createMiddleware(routing);

const MAINTENANCE_HEADERS = {
  "Retry-After": "3600",
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex",
};

interface SecurityContext {
  nonce: string;
  policy: CspPolicy;
}

function securityContext(): SecurityContext {
  const nonce = createNonce();
  const policy = buildContentSecurityPolicy({
    nonce,
    production: process.env.NODE_ENV === "production",
    development: process.env.NODE_ENV === "development",
    reportOnly: process.env.CSP_REPORT_ONLY === "true",
    reportUri: process.env.CSP_REPORT_URI,
    jitsiBaseUrl: process.env.JITSI_BASE_URL,
    s3Endpoint: process.env.S3_ENDPOINT,
    s3BucketName: process.env.S3_BUCKET_NAME,
    s3ForcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
  });
  return { nonce, policy };
}

function requestIdFor(request: NextRequest): string {
  return request.headers.get("x-request-id")?.trim() || crypto.randomUUID();
}

function withSecurityHeaders(
  response: NextResponse,
  requestId: string,
  security: SecurityContext,
): NextResponse {
  response.headers.set("x-request-id", requestId);
  response.headers.set(security.policy.headerName, security.policy.value);
  return response;
}

/**
 * Marks the status route so the locale layout can skip its database reads.
 *
 * This is the only way to signal a layout from the edge without moving ~30 route
 * directories into a route group: a nested layout always runs the parent layout
 * too, so the status page cannot opt out on its own.
 */
const STATUS_LAYOUT_HEADER = "x-status-route";

function forwardedRequestHeaders(
  request: NextRequest,
  requestId: string,
  security: SecurityContext,
): Headers {
  const headers = new Headers(request.headers);
  headers.set("x-request-id", requestId);
  headers.set("x-nonce", security.nonce);
  if (isDatabaseFreeStatusPath(request.nextUrl.pathname)) {
    headers.set(STATUS_LAYOUT_HEADER, "1");
  } else {
    // Never trust an inbound value: a client must not be able to turn off the
    // session lookup for other pages by sending their own header.
    headers.delete(STATUS_LAYOUT_HEADER);
  }
  // Next.js reads the nonce from the enforcing request header to stamp its own
  // scripts, even while the response is report-only.
  headers.set("Content-Security-Policy", security.policy.value);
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

function handleApiCors(
  request: NextRequest,
  requestId: string,
  security: SecurityContext,
): NextResponse {
  const origin = request.headers.get("origin");
  const allowlistConfigured = isCorsAllowlistConfigured();
  const originDenied = Boolean(origin) && allowlistConfigured && !isCorsOriginAllowed(origin);

  if (request.method === "OPTIONS") {
    if (originDenied) return withSecurityHeaders(corsDeniedResponse(), requestId, security);
    const headers =
      origin && isCorsOriginAllowed(origin) ? corsPreflightHeaders(origin) : { Vary: "Origin" };
    return withSecurityHeaders(
      new NextResponse(null, { status: 204, headers }),
      requestId,
      security,
    );
  }

  if (originDenied) return withSecurityHeaders(corsDeniedResponse(), requestId, security);

  const response = NextResponse.next({
    request: { headers: forwardedRequestHeaders(request, requestId, security) },
  });
  for (const [key, value] of Object.entries(corsResponseHeaders(origin))) {
    response.headers.set(key, value);
  }
  return withSecurityHeaders(response, requestId, security);
}

export default function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const requestId = requestIdFor(request);
  const security = securityContext();

  // Maintenance window: storefront + storefront APIs return 503; admin,
  // login, health, readiness, spec, internals, and static assets stay up.
  if (isMaintenanceMode()) {
    if (isMaintenancePausedPath(pathname)) {
      return withSecurityHeaders(maintenanceApiResponse("jobs_paused"), requestId, security);
    }
    if (!isMaintenanceBypassedPath(pathname)) {
      return pathname.startsWith("/api/")
        ? withSecurityHeaders(maintenanceApiResponse("maintenance_mode"), requestId, security)
        : withSecurityHeaders(maintenancePageResponse(), requestId, security);
    }
  }

  // API + spec surface: CORS, never the locale middleware.
  if (pathname.startsWith("/api") || pathname === "/spec" || pathname.startsWith("/spec/")) {
    return isApiOrSpecPath(pathname)
      ? handleApiCors(request, requestId, security)
      : withSecurityHeaders(
          NextResponse.next({
            request: { headers: forwardedRequestHeaders(request, requestId, security) },
          }),
          requestId,
          security,
        );
  }

  // Optional API-only deployment: storefront pages 404, admin/login/API/spec stay.
  if (isHeadlessStorefrontOnly() && isStorefrontPath(pathname)) {
    return withSecurityHeaders(new NextResponse("Not Found", { status: 404 }), requestId, security);
  }

  // Pages: next-intl runs on a request whose headers carry the nonce/CSP so the
  // rendered document (including rewrites) can stamp inline scripts.
  const localizedRequest = new NextRequest(request, {
    headers: forwardedRequestHeaders(request, requestId, security),
  });
  return withSecurityHeaders(intlMiddleware(localizedRequest), requestId, security);
}

export const config = {
  // Include /api so the CORS branch runs; /_next, /_vercel and static files are
  // skipped. Prefetches are deliberately NOT excluded here: the matcher applies
  // to every method, so a header-only exclusion would let a crafted POST skip
  // maintenance mode and CORS. Prefetch responses are still safe to stamp.
  matcher: ["/((?!_next|_vercel|.*\\..*).*)"],
};
