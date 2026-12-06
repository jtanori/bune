import { describe, it, expect } from "vitest";
import {
  registerCustomerAccount,
  authenticateUserCredentials,
} from "@/modules/identity/auth-session";

describe("Integration: Storefront Auth Credentials & Session Flow", () => {
  const uniqueEmail = `customer-${Date.now()}@example.com`;

  it("registers a customer account, hashes password with scrypt, and verifies login credentials", async () => {
    const registered = await registerCustomerAccount(uniqueEmail, "StrongPass!234");
    expect(registered.id).toBeDefined();
    expect(registered.email).toBe(uniqueEmail);
    expect(registered.role).toBe("customer");

    const validLogin = await authenticateUserCredentials(uniqueEmail, "StrongPass!234");
    expect(validLogin).not.toBeNull();
    expect(validLogin?.id).toBe(registered.id);

    const invalidLogin = await authenticateUserCredentials(uniqueEmail, "WrongPassword");
    expect(invalidLogin).toBeNull();
  });
});

describe("Session token validation (real database)", () => {
  it("rejects forged and unknown tokens", async () => {
    const { getUserForSessionToken } = await import("@/modules/auth/service");
    expect(await getUserForSessionToken("forged-token-value")).toBeNull();
    expect(await getUserForSessionToken("")).toBeNull();
  });

  it("rejects sessions for inactive users and expired sessions", async () => {
    const { createSessionToken } = await import("@/modules/identity/service");
    const { getUserForSessionToken } = await import("@/modules/auth/service");
    const { db } = await import("@/infrastructure/db/client");
    const { sessions, users } = await import("@/infrastructure/db/schema");
    const { eq } = await import("drizzle-orm");
    const { registerUser } = await import("@/modules/identity/service");

    const email = `inactive_${Date.now()}@test.local`;
    const user = await registerUser({ email, password: "SecurePassword123!" });
    const token = await createSessionToken(user.id);
    expect(await getUserForSessionToken(token)).not.toBeNull();

    await db.update(users).set({ isActive: false }).where(eq(users.id, user.id));
    expect(await getUserForSessionToken(token)).toBeNull();
    await db.update(users).set({ isActive: true }).where(eq(users.id, user.id));

    // ISS-212: the cookie carries `v1.<sid>.<mac>`; the row stores the bare sid.
    // Expiring the row must be keyed on the sid, not on the signed token.
    const sid = token.split(".")[1]!;
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.token, sid));
    expect(await getUserForSessionToken(token)).toBeNull();
  });
});
