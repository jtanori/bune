import { describe, expect, it } from "vitest";
import type { CORSRule } from "@aws-sdk/client-s3";
import {
  buildBucketCorsPolicy,
  configuredBucketOrigins,
  evaluateBucketCors,
  resolveForcePathStyle,
} from "../../scripts/deploy/bucket-cors";

const origins = ["https://www.bretu.dev", "https://bretu.dev"];

describe("Unit: bucket CORS policy builder", () => {
  it("emits POST-only with the configured origins and ETag exposure", () => {
    expect(buildBucketCorsPolicy(origins)).toEqual({
      CORSRules: [
        {
          AllowedOrigins: origins,
          AllowedMethods: ["POST"],
          AllowedHeaders: ["*"],
          ExposeHeaders: ["ETag"],
          MaxAgeSeconds: 3000,
        },
      ],
    });
  });

  it("deduplicates origins and derives them from URL/host inputs", () => {
    expect(configuredBucketOrigins("https://www.bretu.dev", "https://www.bretu.dev/")).toEqual([
      "https://www.bretu.dev",
    ]);
  });

  it("rejects non-HTTPS, localhost, paths, ports, and empty input", () => {
    expect(() => configuredBucketOrigins("http://www.bretu.dev")).toThrow(/HTTPS/);
    expect(() => configuredBucketOrigins("https://localhost:3000")).toThrow(
      /public HTTPS|localhost|bare HTTPS/,
    );
    expect(() => configuredBucketOrigins("https://www.bretu.dev/admin")).toThrow(/bare HTTPS/);
    expect(() => configuredBucketOrigins("https://www.bretu.dev:8443")).toThrow(/bare HTTPS/);
    expect(() => configuredBucketOrigins()).toThrow(/At least one production origin/);
  });
});

describe("Unit: bucket CORS path style", () => {
  it("defaults to path style like the application", () => {
    expect(resolveForcePathStyle(undefined)).toBe(true);
    expect(resolveForcePathStyle("true")).toBe(true);
    expect(resolveForcePathStyle("")).toBe(true);
    expect(resolveForcePathStyle("false")).toBe(false);
  });
});

describe("Unit: bucket CORS evaluator", () => {
  const expected = buildBucketCorsPolicy(origins);
  const baseRule = expected.CORSRules[0]!;
  const rule = (overrides: Partial<CORSRule>): CORSRule => ({ ...baseRule, ...overrides });

  it("passes the exact narrow policy", () => {
    expect(evaluateBucketCors(expected.CORSRules, expected)).toEqual({ ok: true, failures: [] });
  });

  it("fails on a wildcard origin", () => {
    const result = evaluateBucketCors([rule({ AllowedOrigins: ["*"] })], expected);
    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain('allows "*"');
  });

  it("fails on methods the app does not use", () => {
    const result = evaluateBucketCors(
      [rule({ AllowedMethods: ["GET", "PUT", "POST", "DELETE"] })],
      expected,
    );
    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("expected POST only");
  });

  it("fails on an unexpected origin", () => {
    const result = evaluateBucketCors(
      [rule({ AllowedOrigins: [...origins, "https://evil.example.com"] })],
      expected,
    );
    expect(result.ok).toBe(false);
    expect(result.failures.join(" ")).toContain("unexpected origin");
  });

  it("fails when ETag is not exposed or headers are not allowed", () => {
    const noEtag = evaluateBucketCors([rule({ ExposeHeaders: [] })], expected);
    expect(noEtag.ok).toBe(false);
    expect(noEtag.failures.join(" ")).toContain("does not expose ETag");

    const noHeaders = evaluateBucketCors([rule({ AllowedHeaders: [] })], expected);
    expect(noHeaders.ok).toBe(false);
    expect(noHeaders.failures.join(" ")).toContain('AllowedHeaders must include "*"');
  });

  it("fails when no policy exists", () => {
    expect(evaluateBucketCors(undefined, expected).ok).toBe(false);
    expect(evaluateBucketCors([], expected).failures).toContain(
      "No bucket CORS policy is configured.",
    );
  });

  it("fails when the configured origins are split across rules", () => {
    const result = evaluateBucketCors(
      [
        rule({ AllowedOrigins: ["https://www.bretu.dev"] }),
        rule({ AllowedOrigins: ["https://bretu.dev"] }),
      ],
      expected,
    );
    expect(result.ok).toBe(false);
    expect(result.failures).toContain("No rule covers every configured origin with POST.");
  });
});
