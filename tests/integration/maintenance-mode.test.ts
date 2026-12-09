import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import middleware from "@/middleware";

const BASE = "https://shop.example.com";

function request(pathname: string, init?: ConstructorParameters<typeof NextRequest>[1]) {
  return new NextRequest(`${BASE}${pathname}`, init);
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Integration: maintenance mode (DBM-AC-07)", () => {
  it("returns a 503 maintenance page for storefront pages", async () => {
    vi.stubEnv("MAINTENANCE_MODE", "true");

    const response = middleware(request("/en"));
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("3600");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toContain("text/html");

    const html = await response.text();
    expect(html.toLowerCase()).toContain("maintenance");
    expect(html).not.toContain("localhost");
  });

  it("covers localized storefront routes", async () => {
    vi.stubEnv("MAINTENANCE_MODE", "true");
    expect(middleware(request("/es-MX/privacy")).status).toBe(503);
    expect(middleware(request("/en/products/classic-hoodie")).status).toBe(503);
  });

  it("keeps the status page reachable, because that is when it is needed", async () => {
    // ISS-164: a customer hitting the maintenance page has one question — "is
    // the store down or is it me?". The page that answers it must not itself
    // return the maintenance page.
    vi.stubEnv("MAINTENANCE_MODE", "true");
    expect(middleware(request("/en/status")).status).not.toBe(503);
    expect(middleware(request("/es-MX/status")).status).not.toBe(503);
  });

  it("pauses the background worker with a machine-readable 503", async () => {
    vi.stubEnv("MAINTENANCE_MODE", "true");

    const response = middleware(request("/api/jobs/process", { method: "POST" }));
    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("3600");
    expect(response.headers.get("x-robots-tag")).toContain("noindex");

    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("jobs_paused");
  });

  it("pauses storefront API writes with a machine-readable 503", async () => {
    vi.stubEnv("MAINTENANCE_MODE", "true");

    const response = middleware(request("/api/v1/cart", { method: "POST" }));
    expect(response.status).toBe(503);

    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe("maintenance_mode");
  });

  it("keeps health, readiness, admin, login, and spec reachable", () => {
    vi.stubEnv("MAINTENANCE_MODE", "true");

    for (const pathname of [
      "/api/health",
      "/api/ready",
      "/en/admin",
      "/es-MX/admin/orders",
      "/en/login",
      "/en/owner-setup",
      "/spec",
      "/spec/agent",
    ]) {
      expect(middleware(request(pathname)).status, pathname).not.toBe(503);
    }
  });

  it("keeps Next internals and static assets reachable", () => {
    vi.stubEnv("MAINTENANCE_MODE", "true");

    expect(middleware(request("/_next/static/chunk.js")).status).not.toBe(503);
    expect(middleware(request("/favicon.ico")).status).not.toBe(503);
  });

  it("does nothing when maintenance mode is off", () => {
    vi.stubEnv("MAINTENANCE_MODE", "false");
    expect(middleware(request("/en")).status).not.toBe(503);
    expect(middleware(request("/api/jobs/process", { method: "POST" })).status).not.toBe(503);
  });
});
