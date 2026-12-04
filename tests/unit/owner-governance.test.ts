import { describe, expect, it, beforeEach } from "vitest";
import { canManageTargetRole } from "@/modules/authorization/owner-governance";
import {
  checkOwnerClaimRateLimit,
  recordOwnerClaimFailure,
  resetOwnerClaimRateLimit,
} from "@/modules/identity/owner-claim-rate-limit";

describe("Unit: owner governance role matrix (OWN-AC-04/05)", () => {
  it("lets admins manage non-owner rows only", () => {
    expect(canManageTargetRole("admin", "customer", "collaborator")).toBe(true);
    expect(canManageTargetRole("admin", "collaborator", "admin")).toBe(true);
    expect(canManageTargetRole("admin", "admin", "customer")).toBe(true);

    expect(canManageTargetRole("admin", "customer", "owner")).toBe(false);
    expect(canManageTargetRole("admin", "owner", "admin")).toBe(false);
    expect(canManageTargetRole("admin", "owner", "owner")).toBe(false);
  });

  it("lets owners manage every row, including owner rows", () => {
    expect(canManageTargetRole("owner", "customer", "admin")).toBe(true);
    expect(canManageTargetRole("owner", "customer", "owner")).toBe(true);
    expect(canManageTargetRole("owner", "owner", "admin")).toBe(true);
    expect(canManageTargetRole("owner", "owner", "owner")).toBe(true);
  });

  it("lets the system/CLI path change any row", () => {
    expect(canManageTargetRole("system", "owner", "admin")).toBe(true);
    expect(canManageTargetRole("system", "customer", "owner")).toBe(true);
  });

  it("rejects collaborators and customers entirely", () => {
    expect(canManageTargetRole("collaborator", "customer", "admin")).toBe(false);
    expect(canManageTargetRole("customer", "customer", "admin")).toBe(false);
  });
});

describe("Unit: owner claim rate limiter (OWN-AC-06)", () => {
  beforeEach(() => {
    resetOwnerClaimRateLimit();
  });

  it("allows five attempts and blocks the sixth in the window", () => {
    const key = "user:ip";
    const now = 1_000_000;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(checkOwnerClaimRateLimit(key, now).allowed).toBe(true);
      recordOwnerClaimFailure(key, now);
    }

    const blocked = checkOwnerClaimRateLimit(key, now);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterMs).toBeGreaterThan(0);
  });

  it("resets after the window", () => {
    const key = "user:ip";
    const now = 1_000_000;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      recordOwnerClaimFailure(key, now);
    }
    expect(checkOwnerClaimRateLimit(key, now).allowed).toBe(false);
    expect(checkOwnerClaimRateLimit(key, now + 15 * 60 * 1000 + 1).allowed).toBe(true);
  });

  it("scopes buckets by user and IP", () => {
    const now = 1_000_000;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      recordOwnerClaimFailure("user-a:ip-1", now);
    }
    expect(checkOwnerClaimRateLimit("user-a:ip-1", now).allowed).toBe(false);
    expect(checkOwnerClaimRateLimit("user-a:ip-2", now).allowed).toBe(true);
    expect(checkOwnerClaimRateLimit("user-b:ip-1", now).allowed).toBe(true);
  });
});
