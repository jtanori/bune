import { describe, expect, it } from "vitest";
import { rejectReason } from "../e2e/helpers/db-target";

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
