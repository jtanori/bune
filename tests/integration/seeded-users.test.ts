import { describe, it, expect } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { authenticateUserCredentials } from "@/modules/identity/auth-session";

/**
 * ISS-121 regression: scripts/seed.ts computed password hashes but never
 * persisted them, and never created the customer account at all — so every
 * seeded credential login failed and three Gate 6 E2E specs timed out on
 * `page.waitForURL` (first observed in CI run 47057686332).
 *
 * These tests assert against the database CI has already seeded: the
 * "Run Database Migrations & Seed" step (ci.yml) runs before Gate 4. When a
 * seeded account is missing, the failure message says how to re-seed.
 */
describe("Integration: Seeded Users Can Authenticate", () => {
  const seededAccounts = [
    { email: "admin@example.com", password: "AdminPassword123!", role: "admin" },
    { email: "owner@example.com", password: "OwnerPassword123!", role: "owner" },
    { email: "collaborator@example.com", password: "CollaboratorPassword123!", role: "collaborator" },
    { email: "customer@example.com", password: "CustomerPassword123!", role: "customer" },
  ] as const;

  it("seed step persists password hashes and roles for all credential accounts", async () => {
    for (const account of seededAccounts) {
      const [row] = await db
        .select({
          passwordHash: users.passwordHash,
          role: users.role,
          mfaEnabled: users.mfaEnabled,
        })
        .from(users)
        .where(eq(users.email, account.email))
        .limit(1);

      expect(
        row,
        `seeded user ${account.email} is missing — run: npx tsx scripts/seed.ts`,
      ).toBeDefined();
      expect(
        row!.passwordHash,
        `${account.email} has no persisted password hash (ISS-121 seed regression)`,
      ).not.toBeNull();
      expect(row!.passwordHash).toMatch(/^scrypt:/);
      expect(row!.role).toBe(account.role);
      // E2E specs log in without a TOTP field; seeded fixtures must not
      // carry MFA (the seed upsert must never alter mfa_enabled).
      expect(row!.mfaEnabled).toBe(false);
    }
  });

  for (const account of seededAccounts) {
    it(`authenticates ${account.email} with the seeded password and rejects a wrong one`, async () => {
      const authed = await authenticateUserCredentials(account.email, account.password);
      expect(
        authed,
        `credential login as ${account.email} failed (ISS-121 seed regression)`,
      ).not.toBeNull();
      expect(authed?.role).toBe(account.role);

      const wrong = await authenticateUserCredentials(account.email, "DefinitelyWrong123!");
      expect(wrong).toBeNull();
    });
  }
});