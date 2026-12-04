import { describe, expect, it } from "vitest";
import {
  claimOwnership,
  isOwnerSetupConfigured,
  ownerSetupEmailAllowed,
  ownerSetupTokensMatch,
  OwnerClaimError,
} from "@/modules/identity/owner-bootstrap";

describe("Unit: owner claim token and email (OWN-AC-06)", () => {
  it("compares tokens by SHA-256 digest and constant time", () => {
    expect(ownerSetupTokensMatch("correct-horse", "correct-horse")).toBe(true);
    expect(ownerSetupTokensMatch("correct-horse", "correct-horsf")).toBe(false);
    expect(ownerSetupTokensMatch("", "correct-horse")).toBe(false);
    expect(ownerSetupTokensMatch("correct-horse", "")).toBe(false);
  });

  it("requires the configured token to be non-empty", () => {
    expect(isOwnerSetupConfigured({ OWNER_SETUP_TOKEN: "  " })).toBe(false);
    expect(isOwnerSetupConfigured({})).toBe(false);
    expect(isOwnerSetupConfigured({ OWNER_SETUP_TOKEN: "secret" })).toBe(true);
  });

  it("allows any email when OWNER_SETUP_EMAIL is unset", () => {
    expect(ownerSetupEmailAllowed("anyone@example.com", {})).toBe(true);
    expect(ownerSetupEmailAllowed("anyone@example.com", { OWNER_SETUP_EMAIL: "  " })).toBe(true);
  });

  it("matches the configured email case-insensitively", () => {
    expect(
      ownerSetupEmailAllowed("Owner@Example.com", { OWNER_SETUP_EMAIL: "owner@example.com" }),
    ).toBe(true);
    expect(
      ownerSetupEmailAllowed("someone@example.com", { OWNER_SETUP_EMAIL: "owner@example.com" }),
    ).toBe(false);
  });

  it("fails closed before touching the database when no token is configured", async () => {
    await expect(
      claimOwnership({
        userId: "00000000-0000-4000-8000-000000000000",
        email: "owner@example.com",
        token: "anything",
        env: {},
      }),
    ).rejects.toMatchObject({ code: "unavailable" satisfies OwnerClaimError["code"] });
  });

  it("rejects a mismatched email before the database transaction", async () => {
    await expect(
      claimOwnership({
        userId: "00000000-0000-4000-8000-000000000000",
        email: "someone@example.com",
        token: "secret",
        env: {
          OWNER_SETUP_TOKEN: "secret",
          OWNER_SETUP_EMAIL: "owner@example.com",
        },
      }),
    ).rejects.toBeInstanceOf(OwnerClaimError);
  });
});
