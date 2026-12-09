import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import middleware from "@/middleware";

const BASE = "https://shop.example.com";

function request(pathname: string) {
  return new NextRequest(`${BASE}${pathname}`);
}

function directive(value: string, name: string): string[] {
  const entry = value
    .split("; ")
    .find((candidate) => candidate === name || candidate.startsWith(`${name} `));
  return entry ? entry.split(" ").slice(1) : [];
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Unit: nonce-based CSP middleware", () => {
  it("emits an enforcing policy with a per-request nonce on pages", () => {
    vi.stubEnv("HEADLESS_STOREFRONT_ONLY", "false");

    const first = middleware(request("/catalog"));
    const policy = first.headers.get("content-security-policy");

    expect(policy).not.toBeNull();
    expect(first.headers.get("content-security-policy-report-only")).toBeNull();
    expect(directive(policy!, "script-src")).toEqual(
      expect.arrayContaining(["'self'", expect.stringMatching(/^'nonce-[A-Za-z0-9]+'$/)]),
    );
    expect(directive(policy!, "script-src")).not.toContain("'unsafe-inline'");
    expect(directive(policy!, "script-src")).not.toContain("'unsafe-eval'");
    expect(first.headers.get("x-request-id")).toBeTruthy();

    const second = middleware(request("/catalog"));
    const firstNonce = directive(policy!, "script-src").find((value) => value.startsWith("'nonce-"));
    const secondNonce = directive(
      second.headers.get("content-security-policy")!,
      "script-src",
    ).find((value) => value.startsWith("'nonce-"));
    expect(secondNonce).not.toBe(firstNonce);
  });

  it("keeps the policy on API responses", () => {
    const response = middleware(request("/api/v1/catalog/products"));
    expect(response.headers.get("content-security-policy")).not.toBeNull();
  });

  it("switches to report-only when CSP_REPORT_ONLY=true", () => {
    vi.stubEnv("CSP_REPORT_ONLY", "true");

    const response = middleware(request("/catalog"));

    expect(response.headers.get("content-security-policy")).toBeNull();
    const reportOnly = response.headers.get("content-security-policy-report-only");
    expect(reportOnly).not.toBeNull();
    expect(reportOnly).toContain("script-src");
  });

  it("uses configured Jitsi and storage origins", () => {
    vi.stubEnv("JITSI_BASE_URL", "https://jitsi.example.com/rooms");
    vi.stubEnv("S3_ENDPOINT", "https://media.example.com/private");

    const policy = middleware(request("/catalog")).headers.get("content-security-policy")!;

    expect(directive(policy, "frame-src")).toContain("https://jitsi.example.com");
    expect(directive(policy, "img-src")).toContain("https://media.example.com");
    expect(directive(policy, "connect-src")).toContain("https://media.example.com");
  });
});
