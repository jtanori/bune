import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import middleware from "@/middleware";

const ALLOWED = "https://app.example.com";
const BASE = "https://api.example.com";

function request(pathname: string, init?: ConstructorParameters<typeof NextRequest>[1]) {
  return new NextRequest(`${BASE}${pathname}`, init);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Unit: headless CORS + storefront toggle middleware", () => {
  it("redirects unprefixed storefront requests to the negotiated locale", () => {
    vi.stubEnv("HEADLESS_STOREFRONT_ONLY", "false");
    const response = middleware(request("/catalog", { headers: { "accept-language": "es-MX" } }));
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get("location")!).pathname).toBe("/es-MX/catalog");
  });

  it("keeps the localized email confirmation page reachable in API-only mode", () => {
    vi.stubEnv("HEADLESS_STOREFRONT_ONLY", "true");
    expect(middleware(request("/en/account/verify-email?token=abc")).status).not.toBe(404);
    expect(middleware(request("/en/account")).status).toBe(404);
  });

  it("reflects an allowlisted origin with Vary and credentials", () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", `${ALLOWED},https://www.example.com`);

    const response = middleware(
      request("/api/v1/catalog/products", { headers: { origin: ALLOWED } }),
    );

    expect(response.headers.get("access-control-allow-origin")).toBe(ALLOWED);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("vary")).toContain("Origin");
    expect(response.headers.get("access-control-allow-origin")).not.toBe("*");
  });

  it("rejects a non-allowlisted browser origin", () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", ALLOWED);

    const response = middleware(
      request("/api/v1/catalog/products", {
        headers: { origin: "https://evil.example.com" },
      }),
    );

    expect(response.status).toBe(403);
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("handles OPTIONS preflight for allowlisted origins", async () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", ALLOWED);

    const response = middleware(
      request("/api/v1/cart", {
        method: "OPTIONS",
        headers: {
          origin: ALLOWED,
          "access-control-request-method": "POST",
        },
      }),
    );

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-methods")).toContain("POST");
    expect(response.headers.get("access-control-allow-headers")).toContain("X-Cart-Id");
    expect(response.headers.get("access-control-allow-headers")).toContain("Authorization");
  });

  it("does not emit wildcard CORS when no allowlist is configured", () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", "");

    const response = middleware(
      request("/api/v1/cart", { headers: { origin: "https://random.example.com" } }),
    );

    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(response.headers.get("vary")).toContain("Origin");
  });

  it("passes server-to-server requests without an Origin header", () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", ALLOWED);

    const response = middleware(request("/api/v1/catalog/products"));

    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(response.headers.get("vary")).toContain("Origin");
  });

  it("applies CORS to /spec and leaves non-v1 API routes alone", () => {
    vi.stubEnv("CORS_ALLOWED_ORIGINS", ALLOWED);

    const spec = middleware(request("/spec", { headers: { origin: ALLOWED } }));
    expect(spec.headers.get("access-control-allow-origin")).toBe(ALLOWED);

    const health = middleware(request("/api/health"));
    expect(health.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("404s storefront pages but keeps admin, login, API and spec when HEADLESS_STOREFRONT_ONLY=true", () => {
    vi.stubEnv("HEADLESS_STOREFRONT_ONLY", "true");
    vi.stubEnv("CORS_ALLOWED_ORIGINS", ALLOWED);

    expect(middleware(request("/en/catalog")).status).toBe(404);
    expect(middleware(request("/en")).status).toBe(404);
    expect(middleware(request("/es-MX/products/classic-hoodie")).status).toBe(404);

    expect(middleware(request("/en/admin")).status).not.toBe(404);
    expect(middleware(request("/en/login")).status).not.toBe(404);
    expect(middleware(request("/en/owner-setup")).status).not.toBe(404);
    expect(middleware(request("/api/v1/catalog/products")).status).not.toBe(404);
    expect(middleware(request("/spec")).status).not.toBe(404);
  });
});
