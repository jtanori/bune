import { describe, expect, it } from "vitest";
import {
  SESSION_TOKEN_VERSION,
  SessionSigningKeyMissingError,
  resolveSigningKey,
  signSessionToken,
  verifySessionToken,
} from "../../src/modules/auth/session-token";

/**
 * ISS-212 / G-S05. The claim in the env templates was that
 * `BETTER_AUTH_SECRET` signs sessions. Before this change it was read by
 * nothing, so these tests assert the property an operator relies on:
 * rotating the secret invalidates every token.
 */

const ENV = { BETTER_AUTH_SECRET: "k1-a-long-random-signing-secret", NODE_ENV: "test" };
const SID = "a".repeat(64);

describe("Unit: session token signing (ISS-212 / G-S05)", () => {
  it("issues a v1 token carrying the sid and a MAC", () => {
    const token = signSessionToken(SID, ENV);
    expect(token.startsWith(`${SESSION_TOKEN_VERSION}.${SID}.`)).toBe(true);
    const mac = token.split(".")[2]!;
    // base64url HMAC-SHA256 is 43 characters, no padding.
    expect(mac).toHaveLength(43);
    expect(mac).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("verifies a token it issued and recovers the sid", () => {
    const result = verifySessionToken(signSessionToken(SID, ENV), ENV);
    expect(result).toEqual({ ok: true, sid: SID, format: "signed" });
  });

  it("rejects a token signed with a different secret — the rotation guarantee", () => {
    const issued = signSessionToken(SID, ENV);
    const rotated = { ...ENV, BETTER_AUTH_SECRET: "k2-different-secret" };
    expect(verifySessionToken(issued, rotated)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("rejects a tampered sid", () => {
    const token = signSessionToken(SID, ENV);
    const parts = token.split(".");
    parts[1] = "b".repeat(64);
    expect(verifySessionToken(parts.join("."), ENV)).toEqual({
      ok: false,
      reason: "bad_signature",
    });
  });

  it("rejects a tampered MAC", () => {
    const token = signSessionToken(SID, ENV);
    const forged = `${token.slice(0, -1)}${token.at(-1) === "A" ? "B" : "A"}`;
    expect(verifySessionToken(forged, ENV)).toEqual({ ok: false, reason: "bad_signature" });
  });

  it("rejects malformed input without throwing", () => {
    for (const bad of ["", "v1.short.mac", "v2." + SID + ".x", "not-a-token", "v1.."]) {
      const result = verifySessionToken(bad, ENV);
      expect(result.ok).toBe(false);
    }
  });

  it("accepts a legacy bare-hex token by default and rejects it when opt-in strict", () => {
    expect(verifySessionToken(SID, ENV)).toEqual({ ok: true, sid: SID, format: "legacy" });
    expect(verifySessionToken(SID, { ...ENV, SESSION_TOKEN_LEGACY_ACCEPT: "false" })).toEqual({
      ok: false,
      reason: "legacy_rejected",
    });
  });

  it("fails closed in production when the secret is missing", () => {
    expect(() => resolveSigningKey({ NODE_ENV: "production" })).toThrow(
      SessionSigningKeyMissingError,
    );
    expect(() =>
      signSessionToken(SID, { NODE_ENV: "production", BETTER_AUTH_SECRET: "  " }),
    ).toThrow(SessionSigningKeyMissingError);
  });

  it("uses a clearly-fake development key outside production", () => {
    const key = resolveSigningKey({ NODE_ENV: "development" });
    expect(key).toBe("development-session-signing-key");
    // A blank secret must not be treated as provisioned.
    expect(resolveSigningKey({ NODE_ENV: "development", BETTER_AUTH_SECRET: "" })).toBe(key);
  });

  it("treats an empty production secret as missing rather than signing with nothing", () => {
    expect(() => resolveSigningKey({ NODE_ENV: "production", BETTER_AUTH_SECRET: "" })).toThrow();
  });
});
