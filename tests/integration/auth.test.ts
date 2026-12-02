import { describe, it, expect, beforeEach } from "vitest";
import { registerUser, authenticateUser, validateSessionToken, invalidateSession } from "@/modules/identity/service";
import { assertAdmin, assertAuthenticated, ForbiddenError, UnauthorizedError } from "@/modules/authorization/guards";
import { sql } from "@/infrastructure/db/client";

describe("Identity & RBAC Integration Tests (Real Database)", () => {
  const testEmail = `test_${Date.now()}@test.local`;
  const testPassword = "SecurePassword123!";

  it("registers a new customer user and hashes password with scrypt", async () => {
    const user = await registerUser({
      email: testEmail,
      password: testPassword,
    });

    expect(user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
    expect(user.email).toBe(testEmail);
    expect(user.role).toBe("customer");
    expect(user.isActive).toBe(true);

    // Verify hash format in PostgreSQL
    const rows = await sql`SELECT password_hash FROM users WHERE id = ${user.id}`;
    expect(rows[0]?.password_hash).toMatch(/^scrypt:[0-9a-f]+:[0-9a-f]+$/);
  });

  it("authenticates registered user and issues a valid session token", async () => {
    const auth = await authenticateUser(testEmail, testPassword);
    expect(auth.user.email).toBe(testEmail);
    expect(auth.sessionToken).toBeDefined();

    const sessionUser = await validateSessionToken(auth.sessionToken);
    expect(sessionUser).toBeDefined();
    expect(sessionUser?.id).toBe(auth.user.id);
  });

  it("rejects invalid password authentication", async () => {
    await expect(authenticateUser(testEmail, "WrongPassword!")).rejects.toThrow("Invalid email or password");
  });

  it("enforces role guards server-side (prevents customer from acting as admin)", async () => {
    const auth = await authenticateUser(testEmail, testPassword);
    
    // Authenticated check passes
    expect(() => assertAuthenticated(auth.user)).not.toThrow();

    // Admin assertion must throw ForbiddenError
    expect(() => assertAdmin(auth.user)).toThrow(ForbiddenError);
  });

  it("invalidates session token upon logout", async () => {
    const auth = await authenticateUser(testEmail, testPassword);
    await invalidateSession(auth.sessionToken);

    const sessionUser = await validateSessionToken(auth.sessionToken);
    expect(sessionUser).toBeNull();
  });
});
