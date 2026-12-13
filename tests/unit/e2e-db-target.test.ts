import { describe, expect, it, vi } from "vitest";
import { assertLocalTestDatabase, rejectReason } from "../e2e/helpers/db-target";

/**
 * The E2E seeding guard (ISS-190 / #176).
 *
 * `postgres.js` accepts a comma-separated host list and falls through to the
 * next host when one refuses the connection. A guard that merely looks for
 * `localhost` *somewhere* in the URL therefore passes
 * `postgres://localhost:5434,db.example.test:5432/prod` — and the specs using
 * it DELETE their prefixed fixture rows, which would then run against the
 * remote host. These cases pin the refusal.
 */
describe("e2e database target guard", () => {
  it("uses the disposable E2E target even when the development URL is exported", () => {
    vi.stubEnv("DATABASE_URL", "postgres://localhost:5434/commerce_bune");
    vi.stubEnv("DATABASE_URL_UNPOOLED", "postgres://localhost:5434/other");
    vi.stubEnv("E2E_DATABASE_URL", undefined);
    try {
      const target = () => assertLocalTestDatabase("themed E2E");
      expect(target()).toBe("postgres://commerce:commerce@localhost:5434/commerce_bune_test");
      const override = "postgres://127.0.0.1:55434/disposable";
      vi.stubEnv("E2E_DATABASE_URL", override);
      expect(target()).toBe(override);
      vi.stubEnv("E2E_DATABASE_URL", "postgres://db.example.test/remote");
      expect(target).toThrow(/non-local database.*E2E_DATABASE_URL/);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("accepts the documented single-host local database", () => {
    expect(rejectReason("postgres://commerce:commerce@localhost:5434/commerce_bune")).toBeNull();
    expect(rejectReason("postgres://commerce@127.0.0.1:5434/commerce_bune")).toBeNull();
    expect(rejectReason("postgres://commerce@[::1]:5434/commerce_bune")).toBeNull();
  });

  it("rejects a single remote host", () => {
    expect(rejectReason("postgres://user:pw@db.example.test:5432/commerce")).toMatch(/non-local/);
  });

  it("rejects a local-then-remote host list", () => {
    // The exact shape that defeats a naive "find localhost" check.
    const url = "postgres://commerce:pw@localhost:5434,db.example.test:5432/commerce";
    expect(rejectReason(url)).toMatch(/multi-host/);
  });

  it("rejects a remote-then-local host list", () => {
    const url = "postgres://commerce:pw@db.example.test:5432,localhost:5434/commerce_bune";
    expect(rejectReason(url)).toMatch(/multi-host/);
  });

  it("rejects an unparseable URL instead of guessing", () => {
    expect(rejectReason("not a url")).toMatch(/cannot be parsed/);
  });

  it("keeps credentials out of the message", () => {
    const reason = rejectReason("postgres://user:hunter2@db.example.test:5432/commerce");
    expect(reason).not.toContain("hunter2");
    expect(reason).toContain("db.example.test");
  });
});
