import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Registration role guard (ISS-124 follow-up).
 *
 * `RegisterInput.role` is typed, but types are erased at runtime: a JavaScript
 * caller, or a TypeScript cast, can still widen it to `owner`. These tests pin
 * the runtime allowlist and — the part that matters — that rejection happens
 * *before* any database access, so the guard cannot be walked around by a role
 * that also collides with an existing account.
 *
 * The DB client is mocked with a proxy that throws on first touch and records
 * the access, which lets each case distinguish "rejected by the guard" from
 * "passed the guard and reached the database".
 */

const { dbAccesses } = vi.hoisted(() => ({ dbAccesses: [] as string[] }));

vi.mock("@/infrastructure/db/client", () => ({
  db: new Proxy(
    {},
    {
      get(_target, property) {
        const name = String(property);
        dbAccesses.push(name);
        throw new Error(`DATABASE_ACCESSED:${name}`);
      },
    },
  ),
}));

async function identity() {
  return import("@/modules/identity/service");
}

async function attempt(role: unknown) {
  const { registerUser } = await identity();
  return registerUser({
    email: "someone@example.com",
    // Never used: every case below throws before password hashing.
    password: "not-used-because-the-guard-throws-first",
    role: role as never,
  });
}

describe("registerUser role guard", () => {
  beforeEach(() => {
    // Other unit files mock the same DB client. With isolate:false the module
    // cache persists across files, so clear it to guarantee this file's
    // throwing proxy is the one the service receives.
    vi.resetModules();
    dbAccesses.length = 0;
  });

  it("exposes an explicit allowlist that excludes owner and collaborator", async () => {
    const { REGISTRATION_ROLES } = await identity();
    expect([...REGISTRATION_ROLES]).toEqual(["customer", "admin"]);

    const roles: readonly string[] = REGISTRATION_ROLES;
    expect(roles).not.toContain("owner");
    expect(roles).not.toContain("collaborator");
  });

  it.each(["owner", "collaborator", "superadmin", "ADMIN", ""])(
    "rejects role %j before touching the database",
    async (role) => {
      await expect(attempt(role)).rejects.toThrow("Invalid registration role");

      expect(dbAccesses, "the role check must run before any query").toEqual([]);
    },
  );

  it.each([undefined, "customer", "admin"])(
    "lets role %s through validation and reaches the database",
    async (role) => {
      // The mocked client throws on first access, so this rejection proves the
      // guard accepted the role rather than that registration succeeded.
      await expect(attempt(role)).rejects.toThrow(/DATABASE_ACCESSED/);

      expect(dbAccesses.length).toBeGreaterThan(0);
    },
  );
});
