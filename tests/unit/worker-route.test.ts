import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/jobs/process/route";

const BASE = "https://shop.example.com/api/jobs/process";

function request(method: "GET" | "POST", headers: Record<string, string> = {}) {
  return new NextRequest(BASE, { method, headers });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Unit: worker route auth for cron GET and POST (REL2-AC-08)", () => {
  it("rejects unauthenticated GET and POST when CRON_SECRET is set", async () => {
    vi.stubEnv("CRON_SECRET", "test-cron-secret");

    for (const handler of [GET, POST]) {
      const response = await handler(request(handler === GET ? "GET" : "POST"));
      expect(response.status).toBe(401);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });

  it("rejects a wrong bearer token", async () => {
    vi.stubEnv("CRON_SECRET", "test-cron-secret");
    // No queue parameter -> the handler runs maintenance + drain. That needs a
    // DB, so this test only asserts the unauthorized branch; the authorized
    // path is covered by tests/integration/worker-route.test.ts.
    const response = await GET(request("GET", { authorization: "Bearer wrong-secret" }));
    expect(response.status).toBe(401);
  });

  it("fails closed with 503 in production when CRON_SECRET is unset", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("CRON_SECRET", "");

    for (const handler of [GET, POST]) {
      const response = await handler(request(handler === GET ? "GET" : "POST"));
      expect(response.status).toBe(503);
      expect(response.headers.get("cache-control")).toBe("no-store");
    }
  });
});
