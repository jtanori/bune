import { describe, expect, it } from "vitest";
import {
  buildContentSecurityPolicy,
  createNonce,
  originFromUrl,
  s3UploadOriginFromConfig,
} from "@/infrastructure/security/csp";

const base = { nonce: "abc123def456", production: true } as const;

function directive(value: string, name: string): string[] {
  const entry = value
    .split("; ")
    .find((candidate) => candidate === name || candidate.startsWith(`${name} `));
  return entry ? entry.split(" ").slice(1) : [];
}

describe("Unit: content security policy", () => {
  it("drops unsafe-inline and unsafe-eval from production scripts", () => {
    const policy = buildContentSecurityPolicy(base);
    const scripts = directive(policy.value, "script-src");

    expect(policy.headerName).toBe("Content-Security-Policy");
    expect(scripts).toContain("'nonce-abc123def456'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
    expect(directive(policy.value, "style-src")).toContain("'unsafe-inline'");
  });

  it("keeps development-only eval and HMR WebSockets out of production", () => {
    const production = buildContentSecurityPolicy(base);
    expect(directive(production.value, "connect-src")).not.toContain("ws:");
    expect(production.value).not.toContain("unsafe-eval");

    const development = buildContentSecurityPolicy({
      ...base,
      production: false,
      development: true,
    });
    expect(directive(development.value, "script-src")).toContain("'unsafe-eval'");
    expect(directive(development.value, "connect-src")).toEqual(
      expect.arrayContaining(["ws:", "wss:"]),
    );
    expect(development.value).not.toContain("upgrade-insecure-requests");
  });

  it("enumerates image, connect, and frame hosts instead of allowing any HTTPS origin", () => {
    const policy = buildContentSecurityPolicy({
      ...base,
      jitsiBaseUrl: "https://jitsi.example.com/rooms",
      s3Endpoint: "https://media.example.com/private",
    });

    expect(directive(policy.value, "img-src")).toEqual(
      expect.arrayContaining([
        "'self'",
        "data:",
        "blob:",
        "https://images.unsplash.com",
        "https://media.example.com",
      ]),
    );
    expect(directive(policy.value, "img-src")).not.toContain("https:");
    expect(directive(policy.value, "connect-src")).toEqual(["'self'", "https://media.example.com"]);
    expect(directive(policy.value, "frame-src")).toEqual(["'self'", "https://jitsi.example.com"]);
    expect(directive(policy.value, "img-src")).not.toContain("https://jitsi.example.com");
  });

  it("adds the hardening directives and the report sink", () => {
    const policy = buildContentSecurityPolicy(base);

    expect(directive(policy.value, "object-src")).toEqual(["'none'"]);
    expect(directive(policy.value, "worker-src")).toEqual(["'self'", "blob:"]);
    expect(directive(policy.value, "base-uri")).toEqual(["'self'"]);
    expect(directive(policy.value, "frame-ancestors")).toEqual(["'self'"]);
    expect(directive(policy.value, "report-uri")).toEqual(["/api/csp-report"]);
    expect(policy.value).toContain("upgrade-insecure-requests");
  });

  it("switches to report-only and accepts a custom sink", () => {
    const policy = buildContentSecurityPolicy({
      ...base,
      reportOnly: true,
      reportUri: "https://reports.example.com/csp",
    });

    expect(policy.headerName).toBe("Content-Security-Policy-Report-Only");
    expect(directive(policy.value, "report-uri")).toEqual(["https://reports.example.com/csp"]);
    expect(policy.value).toContain("script-src");
  });

  it("ignores non-http origins", () => {
    expect(originFromUrl("javascript:alert(1)")).toBeNull();
    expect(originFromUrl("not a url")).toBeNull();
    expect(originFromUrl("https://cdn.example.com/path?q=1")).toBe("https://cdn.example.com");
    expect(originFromUrl(undefined)).toBeNull();
  });

  it("derives virtual-hosted S3 upload origins when forcePathStyle is false", () => {
    expect(
      s3UploadOriginFromConfig({
        s3Endpoint: "http://localhost:9002",
        s3BucketName: "commerce-deliverables",
        s3ForcePathStyle: true,
      }),
    ).toBe("http://localhost:9002");

    expect(
      s3UploadOriginFromConfig({
        s3Endpoint: "https://s3.us-east-1.amazonaws.com",
        s3BucketName: "commerce-deliverables",
        s3ForcePathStyle: false,
      }),
    ).toBe("https://commerce-deliverables.s3.us-east-1.amazonaws.com");

    // Do not skip the bucket prefix just because the endpoint host happens to start with it.
    expect(
      s3UploadOriginFromConfig({
        s3Endpoint: "https://media.example.com",
        s3BucketName: "media",
        s3ForcePathStyle: false,
      }),
    ).toBe("https://media.media.example.com");
  });

  it("creates a base64-safe nonce", () => {
    const nonce = createNonce();
    expect(nonce).toMatch(/^[A-Za-z0-9]+$/);
    expect(nonce).toHaveLength(32);
    expect(createNonce()).not.toBe(nonce);
  });
});
