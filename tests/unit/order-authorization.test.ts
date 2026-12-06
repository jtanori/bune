import { describe, expect, it } from "vitest";
import { canAccessOrder, isGuestProvenable } from "@/modules/orders/authorization";

/**
 * ISS-181 / ACCOUNT-AUDIT U-C02.
 *
 * The page had no authorization at all; the API route did. This module is the
 * single rule both now use, so its matrix is the security boundary and is
 * therefore enumerated exhaustively rather than sampled — including the cases
 * that must *not* pass, which are the ones a future simplification is most
 * likely to break.
 */
const OWNER = { id: "user-owner", role: "customer" };
const OTHER = { id: "user-other", role: "customer" };
const STAFF = { id: "user-admin", role: "admin" };
const COLLAB = { id: "user-collab", role: "collaborator" };

const ACCOUNT_ORDER = { userId: OWNER.id, guestEmail: null };
const GUEST_ORDER = { userId: null, guestEmail: "buyer@example.com" };

describe("Unit: order access for account-owned orders (ISS-181)", () => {
  it("allows the owner", () => {
    expect(canAccessOrder(ACCOUNT_ORDER, OWNER)).toEqual({ allowed: true, reason: "owner" });
  });

  it("denies a different signed-in customer", () => {
    expect(canAccessOrder(ACCOUNT_ORDER, OTHER).allowed).toBe(false);
  });

  it("denies an anonymous caller", () => {
    expect(canAccessOrder(ACCOUNT_ORDER, null).allowed).toBe(false);
  });

  it("denies a guest proof against an account-owned order", () => {
    // Important: knowing the buyer's email must not expose an account's
    // orders. This is the escalation a naive "email matches" rule allows.
    expect(
      canAccessOrder(ACCOUNT_ORDER, null, { email: "buyer@example.com" }).allowed,
    ).toBe(false);
  });

  it("allows admin and owner, and denies a collaborator", () => {
    expect(canAccessOrder(ACCOUNT_ORDER, STAFF)).toEqual({ allowed: true, reason: "staff" });
    expect(canAccessOrder(ACCOUNT_ORDER, { id: "u-owner", role: "owner" })).toEqual({
      allowed: true,
      reason: "staff",
    });
    // `isStaff` is exactly `admin | owner` (auth/permissions.ts:59). A
    // collaborator must NOT read arbitrary orders just by being logged in —
    // their access is scoped to assigned work elsewhere in the product, and
    // this page has no assignment check of its own.
    expect(canAccessOrder(ACCOUNT_ORDER, COLLAB).allowed).toBe(false);
    expect(canAccessOrder(GUEST_ORDER, COLLAB).allowed).toBe(false);
  });
});

describe("Unit: order access for guest orders (ISS-181)", () => {
  it("allows a matching guest email proof", () => {
    expect(canAccessOrder(GUEST_ORDER, null, { email: "buyer@example.com" })).toEqual({
      allowed: true,
      reason: "guest_proof",
    });
  });

  it("matches the email case-insensitively and ignoring whitespace", () => {
    // A buyer who types their address with different capitalisation in the
    // proof form must not be locked out of their own receipt.
    expect(
      canAccessOrder(GUEST_ORDER, null, { email: "  BUYER@Example.COM " }).allowed,
    ).toBe(true);
  });

  it("denies a non-matching email", () => {
    expect(canAccessOrder(GUEST_ORDER, null, { email: "someone@else.com" }).allowed).toBe(false);
  });

  it("denies when no proof was supplied", () => {
    expect(canAccessOrder(GUEST_ORDER, null).allowed).toBe(false);
    expect(canAccessOrder(GUEST_ORDER, null, { email: "" }).allowed).toBe(false);
    expect(canAccessOrder(GUEST_ORDER, null, { email: null }).allowed).toBe(false);
  });

  it("does not treat an empty guestEmail on the order as matching an empty proof", () => {
    // Both sides empty must not compare equal — that would open every
    // guest order whose email is missing.
    const noEmail = { userId: null, guestEmail: null };
    expect(canAccessOrder(noEmail, null, { email: "" }).allowed).toBe(false);
    expect(canAccessOrder(noEmail, null, { email: null }).allowed).toBe(false);
  });

  it("allows staff", () => {
    expect(canAccessOrder(GUEST_ORDER, STAFF).allowed).toBe(true);
  });

  it("denies a signed-in customer who is not the owner of a guest order", () => {
    // A guest order has no account to compare against; being logged in is not
    // proof of anything about it.
    expect(canAccessOrder(GUEST_ORDER, OTHER).allowed).toBe(false);
  });
});

describe("Unit: a missing order is always denied (ISS-181)", () => {
  it("denies null and undefined before any other branch", () => {
    // Positioned first in the implementation so no later branch can treat
    // "not found" as "not restricted".
    expect(canAccessOrder(null, STAFF).allowed).toBe(false);
    expect(canAccessOrder(undefined, OWNER).allowed).toBe(false);
    expect(canAccessOrder(null, null, { email: "buyer@example.com" }).allowed).toBe(false);
  });
});

describe("Unit: guest-provenable hint (ISS-181)", () => {
  it("is true only for an existing order with no account", () => {
    expect(isGuestProvenable(GUEST_ORDER)).toBe(true);
    expect(isGuestProvenable(ACCOUNT_ORDER)).toBe(false);
    expect(isGuestProvenable(null)).toBe(false);
    expect(isGuestProvenable(undefined)).toBe(false);
  });
});
