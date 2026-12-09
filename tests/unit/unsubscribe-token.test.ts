import { afterEach, describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import {
  UNSUBSCRIBE_DEVELOPMENT_SECRET,
  UNSUBSCRIBE_TOKEN_FUTURE_SKEW_SECONDS,
  UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS,
  buildUnsubscribeUrl,
  issueUnsubscribeToken,
  unsubscribeSecret,
  verifyUnsubscribeToken,
} from "@/modules/marketing/unsubscribe-token";
import { maskEmail, resolveUnsubscribeTarget } from "@/modules/marketing/unsubscribe-service";

/**
 * ISS-127 AC-06: the unsubscribe token is the only thing standing between a
 * stranger and another person's opt-out, so the format, the tamper rejection and
 * the expiry are pinned literally here.
 */

const SECRET = "unit-test-unsubscribe-secret";
const NOW = Date.UTC(2026, 11, 9, 12, 0, 0); // 2026-12-09T12:00:00Z
const NOW_SECONDS = Math.floor(NOW / 1000);

function sign(payload: string, secret = SECRET): string {
  return `${Buffer.from(payload, "utf8").toString("base64url")}.${createHmac("sha256", secret)
    .update(payload, "utf8")
    .digest("base64url")}`;
}

// `process.env` is typed with read-only members; the test rewrites them on
// purpose, so it goes through one mutable alias instead of sprinkling casts.
const mutableEnv = process.env as Record<string, string | undefined>;

afterEach(() => {
  delete mutableEnv.UNSUBSCRIBE_SECRET;
  delete mutableEnv.NODE_ENV;
});

describe("Unit: unsubscribe token format (ISS-127 AC-06)", () => {
  it("signs `email|consent_version|issued_at` with HMAC-SHA256, base64url", () => {
    const token = issueUnsubscribeToken(
      { email: "Ada@Example.Test", consentVersion: "base/privacy/en@3", issuedAt: NOW_SECONDS },
      SECRET,
    );
    expect(token).toBeTruthy();

    const [payloadPart, signaturePart] = token!.split(".");
    const payload = Buffer.from(payloadPart!, "base64url").toString("utf8");
    // The address is normalized to lowercase inside the payload: identity is
    // case-insensitive, and the token must agree with the row.
    expect(payload).toBe(`ada@example.test|base/privacy/en@3|${NOW_SECONDS}`);
    // The signature is the HMAC of the *payload string*, not of the encoding.
    const expectedSignature = createHmac("sha256", SECRET)
      .update(payload, "utf8")
      .digest("base64url");
    expect(signaturePart).toBe(expectedSignature);
    // base64url only: no `+`, `/` or `=`, so the token survives a URL and a
    // quoted-printable email body unchanged.
    expect(token).toMatch(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  });

  it("refuses to issue claims that would break the payload framing", () => {
    expect(
      issueUnsubscribeToken(
        { email: "a@b.test", consentVersion: "v|1", issuedAt: NOW_SECONDS },
        SECRET,
      ),
    ).toBeNull();
    expect(
      issueUnsubscribeToken(
        { email: "a@b.test\r\nBcc: x@y.test", consentVersion: "v", issuedAt: NOW_SECONDS },
        SECRET,
      ),
    ).toBeNull();
    expect(
      issueUnsubscribeToken({ email: "a@b.test", consentVersion: "v", issuedAt: 0 }, SECRET),
    ).toBeNull();
  });

  it("returns null with no secret, so no caller can send a link that cannot verify", () => {
    expect(
      issueUnsubscribeToken(
        { email: "a@b.test", consentVersion: "v", issuedAt: NOW_SECONDS },
        null,
      ),
    ).toBeNull();
  });
});

describe("Unit: unsubscribe token verification (ISS-127 AC-06)", () => {
  const claims = {
    email: "ada@example.test",
    consentVersion: "base/privacy/en@3",
    issuedAt: NOW_SECONDS,
  };

  it("accepts a freshly issued token and returns the claims", () => {
    const token = issueUnsubscribeToken(claims, SECRET)!;
    expect(verifyUnsubscribeToken(token, { secret: SECRET, now: NOW })).toEqual({
      ok: true,
      claims,
    });
  });

  it("rejects a tampered payload", () => {
    const token = issueUnsubscribeToken(claims, SECRET)!;
    const [payloadPart, signaturePart] = token.split(".");
    const forgedPayload = Buffer.from(
      `victim@example.test|base/privacy/en@3|${NOW_SECONDS}`,
      "utf8",
    ).toString("base64url");

    expect(
      verifyUnsubscribeToken(`${forgedPayload}.${signaturePart}`, { secret: SECRET, now: NOW }),
    ).toEqual({ ok: false, reason: "tampered" });
    // The original is untouched by the attempt.
    expect(
      verifyUnsubscribeToken(`${payloadPart}.${signaturePart}`, { secret: SECRET, now: NOW }).ok,
    ).toBe(true);
  });

  it("rejects a tampered signature, including a truncated one", () => {
    const token = issueUnsubscribeToken(claims, SECRET)!;
    const [payloadPart, signaturePart] = token.split(".");
    const flipped = signaturePart!.slice(0, -1) + (signaturePart!.endsWith("A") ? "B" : "A");

    expect(
      verifyUnsubscribeToken(`${payloadPart}.${flipped}`, { secret: SECRET, now: NOW }),
    ).toEqual({
      ok: false,
      reason: "tampered",
    });
    // A short signature is caught by the length check, not by timingSafeEqual
    // throwing on unequal buffers.
    expect(
      verifyUnsubscribeToken(`${payloadPart}.${signaturePart!.slice(0, 10)}`, {
        secret: SECRET,
        now: NOW,
      }),
    ).toEqual({ ok: false, reason: "tampered" });
  });

  it("rejects a token signed with a different secret", () => {
    const foreign = issueUnsubscribeToken(claims, "another-deployment-secret")!;
    expect(verifyUnsubscribeToken(foreign, { secret: SECRET, now: NOW })).toEqual({
      ok: false,
      reason: "tampered",
    });
  });

  it("rejects malformed input without throwing", () => {
    for (const bad of [null, undefined, "", ".", "abc.", ".abc", "no-dot-here", "..", "%%%.%%%"]) {
      const result = verifyUnsubscribeToken(bad as string | null | undefined, {
        secret: SECRET,
        now: NOW,
      });
      expect(result.ok, `token ${String(bad)}`).toBe(false);
    }
  });

  it("expires a token older than the 180-day maximum", () => {
    const oldIssued = NOW_SECONDS - UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS;
    const token = sign(`ada@example.test|base/privacy/en@3|${oldIssued}`);

    // Exactly at the boundary is still valid (max age is inclusive).
    expect(verifyUnsubscribeToken(token, { secret: SECRET, now: NOW }).ok).toBe(true);
    // One second later it is expired, and the reason is distinguishable so the
    // page can tell the subscriber what to do.
    const expired = verifyUnsubscribeToken(token, {
      secret: SECRET,
      now: (oldIssued + UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS + 1) * 1000,
    });
    expect(expired).toEqual({ ok: false, reason: "expired" });
  });

  it("rejects a token issued too far in the future", () => {
    const future = NOW_SECONDS + UNSUBSCRIBE_TOKEN_FUTURE_SKEW_SECONDS + 1;
    const token = sign(`ada@example.test|base/privacy/en@3|${future}`);
    expect(verifyUnsubscribeToken(token, { secret: SECRET, now: NOW })).toEqual({
      ok: false,
      reason: "expired",
    });

    // Small clock skew is tolerated, so a server seconds ahead of the signer
    // does not produce "invalid" links.
    const skewed = NOW_SECONDS + UNSUBSCRIBE_TOKEN_FUTURE_SKEW_SECONDS - 1;
    expect(
      verifyUnsubscribeToken(sign(`ada@example.test|base/privacy/en@3|${skewed}`), {
        secret: SECRET,
        now: NOW,
      }).ok,
    ).toBe(true);
  });

  it("reports missing_secret instead of silently accepting when the deployment has none", () => {
    const token = issueUnsubscribeToken(claims, SECRET)!;
    expect(verifyUnsubscribeToken(token, { secret: null, now: NOW })).toEqual({
      ok: false,
      reason: "missing_secret",
    });
  });

  it("rejects a payload with the wrong number of fields even when signed", () => {
    for (const payload of [
      "ada@example.test|v",
      "a|b|c|d",
      "|v|123",
      "ada@example.test|v|not-a-number",
    ]) {
      expect(verifyUnsubscribeToken(sign(payload), { secret: SECRET, now: NOW }).ok).toBe(false);
    }
  });
});

describe("Unit: unsubscribe secret policy (ISS-127 AC-06 fail closed)", () => {
  it("uses the configured secret outside production", () => {
    mutableEnv.UNSUBSCRIBE_SECRET = "configured-secret";
    expect(unsubscribeSecret()).toBe("configured-secret");
  });

  it("falls back to the obviously fake development secret in development", () => {
    expect(process.env.UNSUBSCRIBE_SECRET).toBeUndefined();
    expect(unsubscribeSecret({ requireInProduction: true })).toBe(UNSUBSCRIBE_DEVELOPMENT_SECRET);
  });

  it("fails closed in production when the secret is absent", () => {
    mutableEnv.NODE_ENV = "production";
    expect(unsubscribeSecret({ requireInProduction: true })).toBeNull();
    // Without the requirement the same environment still yields the dev value
    // for callers that are not producing mail.
    expect(unsubscribeSecret()).toBe(UNSUBSCRIBE_DEVELOPMENT_SECRET);
  });
});

describe("Unit: unsubscribe URL and page target (ISS-127 AC-06)", () => {
  it("builds an absolute, locale-aware URL with an encoded token", () => {
    const url = buildUnsubscribeUrl({
      baseUrl: "https://shop.example.test/",
      locale: "es-MX",
      email: "ada@example.test",
      consentVersion: "base/privacy/es-MX@2",
      issuedAt: NOW_SECONDS,
      secret: SECRET,
    })!;
    expect(url.startsWith("https://shop.example.test/es-MX/unsubscribe?token=")).toBe(true);
    // A relative URL in an email is a dead link in every mail client.
    expect(url).toMatch(/^https:\/\//);

    const token = decodeURIComponent(new URL(url).searchParams.get("token")!);
    expect(verifyUnsubscribeToken(token, { secret: SECRET, now: NOW }).ok).toBe(true);
  });

  it("returns null rather than a URL without a secret", () => {
    expect(
      buildUnsubscribeUrl({
        baseUrl: "https://shop.example.test",
        locale: "en",
        email: "ada@example.test",
        consentVersion: "v",
        secret: null,
      }),
    ).toBeNull();
  });

  it("resolves the page target without mutating anything", () => {
    const token = issueUnsubscribeToken(
      { email: "ada@example.test", consentVersion: "v", issuedAt: NOW_SECONDS },
      SECRET,
    )!;
    mutableEnv.UNSUBSCRIBE_SECRET = SECRET;

    const valid = resolveUnsubscribeTarget(token, { now: NOW });
    expect(valid.kind).toBe("valid");
    if (valid.kind === "valid") {
      // The page never renders the address in full.
      expect(valid.maskedEmail).toBe("a••@example.test");
      expect(valid.maskedEmail).not.toContain("ada@");
    }

    expect(resolveUnsubscribeTarget("garbage", { now: NOW })).toEqual({ kind: "invalid" });
    expect(resolveUnsubscribeTarget(null, { now: NOW })).toEqual({ kind: "invalid" });

    const expired = issueUnsubscribeToken(
      {
        email: "ada@example.test",
        consentVersion: "v",
        issuedAt: NOW_SECONDS - UNSUBSCRIBE_TOKEN_MAX_AGE_SECONDS - 5,
      },
      SECRET,
    )!;
    expect(resolveUnsubscribeTarget(expired, { now: NOW })).toEqual({ kind: "expired" });
  });

  it("masks addresses defensively", () => {
    expect(maskEmail("a@b.test")).toBe("a••@b.test");
    expect(maskEmail("ab@b.test")).toBe("a••@b.test");
    expect(maskEmail("longlocalpart@b.test")).toBe("l••••••@b.test");
    expect(maskEmail("not-an-email")).toBe("•••");
  });
});
