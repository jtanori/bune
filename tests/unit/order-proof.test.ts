import { describe, expect, it } from "vitest";
import {
  appendProofCookie,
  hasValidStoredProof,
  issueOrderProof,
  parseProofCookie,
  verifyOrderProof,
} from "@/modules/orders/order-proof";

/**
 * ISS-181 / ACCOUNT-AUDIT U-C02 — the guest order proof.
 *
 * The order page renders items, money and deliverable download buttons.
 * Before this, it had no authorization at all, and order numbers are guessable
 * (`ORD-${Date.now().toString(36)}-${4 random chars}`). Every denial must be
 * indistinguishable from "no such order" or enumeration becomes worthwhile
 * again, so these tests care as much about *what a bad token does not reveal*
 * as about the happy path.
 */
const ORDER_A = "11111111-1111-4111-8111-111111111111";
const ORDER_B = "22222222-2222-4222-8222-222222222222";

describe("Unit: order proof signing (ISS-181)", () => {
  it("accepts a proof it just issued", () => {
    expect(verifyOrderProof(issueOrderProof(ORDER_A), ORDER_A)).toBe(true);
  });

  it("refuses a proof issued for a different order", () => {
    // The critical binding: a valid token for A must never open B.
    expect(verifyOrderProof(issueOrderProof(ORDER_A), ORDER_B)).toBe(false);
  });

  it("refuses a tampered order id inside the payload", () => {
    const valid = issueOrderProof(ORDER_A);
    const decoded = Buffer.from(valid, "base64url").toString("utf8");
    const [, issuedAt, mac] = decoded.split(".");
    const forged = Buffer.from(`${ORDER_B}.${issuedAt}.${mac}`, "utf8").toString("base64url");
    expect(verifyOrderProof(forged, ORDER_B)).toBe(false);
  });

  it("refuses a tampered timestamp", () => {
    const decoded = Buffer.from(issueOrderProof(ORDER_A), "base64url").toString("utf8");
    const [id, , mac] = decoded.split(".");
    const forged = Buffer.from(`${id}.9999999999.${mac}`, "utf8").toString("base64url");
    expect(verifyOrderProof(forged, ORDER_A)).toBe(false);
  });

  it("refuses malformed input without throwing", () => {
    // Reachable from an unauthenticated URL, so it must never crash the page.
    for (const bad of ["", "not-a-token", "!!!", "a.b.c", "....", null, undefined]) {
      expect(() => verifyOrderProof(bad as string, ORDER_A)).not.toThrow();
      expect(verifyOrderProof(bad as string, ORDER_A)).toBe(false);
    }
  });

  it("expires", () => {
    const issued = Date.now();
    const proof = issueOrderProof(ORDER_A, issued);
    const day = 24 * 60 * 60 * 1000;
    expect(verifyOrderProof(proof, ORDER_A, issued + day)).toBe(true);
    // Default TTL is 180 days.
    expect(verifyOrderProof(proof, ORDER_A, issued + 181 * day)).toBe(false);
  });

  it("rejects a token from far in the future", () => {
    // Otherwise a clock-skewed or forged timestamp would never expire.
    const future = Date.now() + 24 * 60 * 60 * 1000;
    const proof = issueOrderProof(ORDER_A, future);
    expect(verifyOrderProof(proof, ORDER_A, Date.now())).toBe(false);
  });
});

describe("Unit: order proof cookie (ISS-181)", () => {
  it("round-trips a proof through the cookie", () => {
    const cookie = appendProofCookie(null, issueOrderProof(ORDER_A));
    expect(hasValidStoredProof(cookie, ORDER_A)).toBe(true);
    expect(hasValidStoredProof(cookie, ORDER_B)).toBe(false);
  });

  it("accumulates several orders, since a browser can place more than one", () => {
    let cookie = appendProofCookie(null, issueOrderProof(ORDER_A));
    cookie = appendProofCookie(cookie, issueOrderProof(ORDER_B));
    expect(hasValidStoredProof(cookie, ORDER_A)).toBe(true);
    expect(hasValidStoredProof(cookie, ORDER_B)).toBe(true);
  });

  it("does not duplicate the same proof", () => {
    const proof = issueOrderProof(ORDER_A);
    const cookie = appendProofCookie(appendProofCookie(null, proof), proof);
    expect(parseProofCookie(cookie)).toHaveLength(1);
  });

  it("bounds the cookie so it cannot grow without limit", () => {
    let cookie: string | null = null;
    for (let i = 0; i < 20; i += 1) {
      cookie = appendProofCookie(cookie, issueOrderProof(`order-${i}`));
    }
    expect(parseProofCookie(cookie).length).toBeLessThanOrEqual(8);
    // The most recent survives; the oldest is evicted.
    expect(hasValidStoredProof(cookie, "order-19")).toBe(true);
    expect(hasValidStoredProof(cookie, "order-0")).toBe(false);
  });

  it("treats an absent or empty cookie as no proof", () => {
    expect(hasValidStoredProof(null, ORDER_A)).toBe(false);
    expect(hasValidStoredProof("", ORDER_A)).toBe(false);
    expect(hasValidStoredProof(",,,", ORDER_A)).toBe(false);
  });
});
