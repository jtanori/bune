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
    const firstNonce = directive(policy!, "script-src").find((value) =>
      value.startsWith("'nonce-"),
    );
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

  it("allows virtual-hosted S3 upload origins in connect-src when forcePathStyle is false", () => {
    vi.stubEnv("S3_ENDPOINT", "https://s3.us-east-1.amazonaws.com");
    vi.stubEnv("S3_BUCKET_NAME", "commerce-deliverables");
    vi.stubEnv("S3_FORCE_PATH_STYLE", "false");

    const policy = middleware(request("/en/admin/products/import")).headers.get(
      "content-security-policy",
    )!;

    expect(directive(policy, "connect-src")).toContain(
      "https://commerce-deliverables.s3.us-east-1.amazonaws.com",
    );
    expect(directive(policy, "img-src")).toContain(
      "https://commerce-deliverables.s3.us-east-1.amazonaws.com",
    );
  });

  it("prefixes virtual-hosted bucket even when the endpoint hostname starts with the bucket name", () => {
    vi.stubEnv("S3_ENDPOINT", "https://media.example.com");
    vi.stubEnv("S3_BUCKET_NAME", "media");
    vi.stubEnv("S3_FORCE_PATH_STYLE", "false");

    const policy = middleware(request("/en/admin/products/import")).headers.get(
      "content-security-policy",
    )!;

    expect(directive(policy, "connect-src")).toContain("https://media.media.example.com");
  });

  // ISS-164: the locale layout skips its database reads only when it sees this
  // request header, and the status page cannot render during an outage without
  // that skip. The header is set from the path, never trusted from the client.
  const statusFlag = (pathname: string, inbound?: string) => {
    const request = new NextRequest(`https://shop.example.com${pathname}`, {
      headers: inbound ? { "x-status-route": inbound } : undefined,
    });
    return middleware(request).headers.get("x-middleware-request-x-status-route");
  };

  it("marks the status route as database-free in both locales", () => {
    expect(statusFlag("/en/status")).toBe("1");
    expect(statusFlag("/es-MX/status")).toBe("1");
    // A bare `/status` is 307ed to the default locale by next-intl before the
    // document is rendered, so the redirect carries no flag and needs none.
    const bare = new NextRequest("https://shop.example.com/status");
    expect(middleware(bare).status).toBe(307);
  });

  it("does not mark other routes", () => {
    expect(statusFlag("/en/account")).toBeNull();
    expect(statusFlag("/en/admin/status")).toBeNull();
  });

  it("ignores a client-supplied status header on other routes", () => {
    // Otherwise any visitor could turn off the session lookup by sending a
    // header, and the header would render signed-out for a signed-in user.
    expect(statusFlag("/en/account", "1")).toBeNull();
    expect(statusFlag("/en", "1")).toBeNull();
  });
});
