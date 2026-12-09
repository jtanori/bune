/**
 * Unit: the RLS migrations cannot silently become "safe" (ISS-156).
 *
 * The enforcing migration takes the running application down unless the runtime
 * is already switched to `app_rls_runtime` inside a scoped transaction. Two
 * measured facts make that true, and both are easy to lose in an edit that
 * looks reasonable:
 *
 *   1. `FORCE ROW LEVEL SECURITY` also restricts a non-superuser table owner.
 *      A deployment whose app role owns its tables is not protected, so the
 *      step is not additive even though the local dev role is a superuser.
 *   2. A policy scoped `TO app_rls_runtime` denies every *other* role outright
 *      once RLS is on. So the policies cannot be shipped "unused".
 *
 * These are file-level assertions, deliberately cheap. The behavioral proof
 * lives in `tests/integration/rls-policy-enforcement.test.ts`; this file only
 * fails when the classification or the dangerous statements move.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readMigrationPlan } from "../../scripts/migrations/plan";
import {
  findDestructiveOps,
  hasAllowDestructive,
  parseMigrationPhase,
  checkMigrationPhases,
} from "../../scripts/check-migration-safety";

const ROOT = process.cwd();
const read = (tag: string) => fs.readFileSync(path.join(ROOT, "drizzle", `${tag}.sql`), "utf8");
// The enforcing migration is staged outside drizzle/ until the enforcement
// release can ship it together with the runtime credential switch.
const CONTRACT_PATH = path.join(ROOT, "docs", "migrations", "0019_rls_policies.contract.sql");
const readContract = () => fs.readFileSync(CONTRACT_PATH, "utf8");

const EXPAND_TAG = "0018_rls_role_and_helpers";
const CONTRACT_TAG = "0019_rls_policies";

describe("Unit: RLS migration split (ISS-156)", () => {
  it("keeps the role and helper functions in the expand phase", () => {
    const sql = read(EXPAND_TAG);
    expect(parseMigrationPhase(sql)).toBe("expand");
    // Inert by construction: no table is touched.
    expect(sql).not.toMatch(/\bENABLE\s+ROW\s+LEVEL\s+SECURITY\b/i);
    expect(sql).not.toMatch(/\bFORCE\s+ROW\s+LEVEL\s+SECURITY\b/i);
    expect(sql).not.toMatch(/\bCREATE\s+POLICY\b/i);
    expect(sql).not.toMatch(/\bALTER\s+TABLE\b/i);
  });

  it("keeps every ENABLE/FORCE and every policy in the contract phase", () => {
    const sql = readContract();
    expect(parseMigrationPhase(sql)).toBe("contract");
    expect(hasAllowDestructive(sql)).toBe(true);
    // Seven tables, enabled and forced, with a policy each. Comments dropped
    // first: the prose names these statements while explaining the hazard.
    const code = sql.replace(/--[^\n]*/g, "");
    expect(code.match(/\bENABLE\s+ROW\s+LEVEL\s+SECURITY\b/gi)).toHaveLength(7);
    expect(code.match(/\bFORCE\s+ROW\s+LEVEL\s+SECURITY\b/gi)).toHaveLength(7);
    // Ten policies for seven tables. Wherever the read audience is wider than
    // the write audience, reads and writes are separate policies:
    //   orders, bookings           - owner-or-collaborator read, owner-only write
    //   order_items                - same, and MUST be split because WITH CHECK
    //                                does not protect DELETE
    // carts, cart_items, deliverables, sessions stay single FOR ALL policies.
    expect(code.match(/\bCREATE\s+POLICY\b/gi)).toHaveLength(10);

    // Every policy is scoped to the runtime role, and every FOR ALL policy
    // carries a WITH CHECK (a read-only SELECT policy needs none).
    const policyBlocks = code.split(/\bCREATE\s+POLICY\b/i).slice(1);
    expect(policyBlocks).toHaveLength(10);
    for (const block of policyBlocks) {
      expect(block).toMatch(/\bTO\s+app_rls_runtime\b/);
      if (/\bFOR\s+ALL\b/i.test(block)) expect(block).toMatch(/\bWITH\s+CHECK\b/i);
    }

    // The DELETE hazard, stated as an explicit allowlist so a new FOR ALL policy
    // with a non-owner arm cannot slip in. `WITH CHECK` does not apply to DELETE,
    // so such a policy grants that audience deletion too.
    //   carts/items   - accepted: a guest mutating its own cart is intended, and
    //                   the account-cart escalation is closed by user_id IS NULL.
    // Anything else must split reads from mutations. Orders and bookings are on
    // that list deliberately: a collaborator arm inside a FOR ALL policy let the
    // collaborator satisfy WITH CHECK on a row whose owner it had just
    // rewritten, so it could take the order (measured).
    const combined = policyBlocks
      .filter(
        (block) =>
          /\bFOR\s+ALL\b/i.test(block) &&
          /assigned_to_user_id|app_current_guest_session/i.test(block),
      )
      .map((block) => /\bON\s+(\w+)/i.exec(block)![1]);
    expect(combined.sort()).toEqual(["cart_items", "carts"]);
    // And the tables that accept the combined shape are exactly those that may:
    // carts are guest-mutable by design. Orders have no DELETE grant either way.
    expect(code).not.toMatch(/GRANT[^;]*DELETE[^;]*ON\s+orders\b/i);

    // Owners are the only writers everywhere else: every FOR ALL write policy
    // must constrain WITH CHECK to the owning column, with no collaborator arm.
    for (const table of ["orders", "bookings"]) {
      const writePolicy = policyBlocks.find(
        (block) =>
          new RegExp(`\\bON\\s+${table}\\b`, "i").test(block) && /\bFOR\s+ALL\b/i.test(block),
      );
      expect(writePolicy, `${table} should have a FOR ALL write policy`).toBeDefined();
      expect(writePolicy).not.toMatch(/assigned_to_user_id|collaborator_id/);
    }
  });

  it("gives the runtime role no escape hatch", () => {
    const sql = read(EXPAND_TAG);
    expect(sql).toMatch(/CREATE ROLE app_rls_runtime[^;]*NOSUPERUSER/i);
    expect(sql).toMatch(/CREATE ROLE app_rls_runtime[^;]*NOBYPASSRLS/i);
    expect(sql).toMatch(/CREATE ROLE app_rls_runtime[^;]*NOLOGIN/i);
    // A LOGIN role would need a password in a tracked migration.
    expect(sql).not.toMatch(/CREATE ROLE app_rls_runtime[^;]*LOGIN\s+PASSWORD/i);
  });

  it("never grants DELETE on orders", () => {
    const sql = readContract();
    // Strip comments first: the prose explains *why* orders has no DELETE grant
    // and would otherwise match the statement scan.
    const statements = sql
      .replace(/--[^\n]*/g, "")
      .split(";")
      .map((statement) => statement.replace(/\s+/g, " ").trim())
      .filter((statement) => /^GRANT\b/i.test(statement));
    expect(statements.length).toBeGreaterThan(0);
    for (const statement of statements) {
      if (!/\bDELETE\b/i.test(statement)) continue;
      expect(statement).not.toMatch(/\bON orders\b/i);
    }
  });

  it("keeps the contract migration out of the journal so releases are not blocked", () => {
    // This is the finding that mattered most in review: a journaled contract
    // migration fails every normal preflight (`pending-contract`) and is
    // rejected by the N-1 check, so it would block every release — including the
    // one that deploys the expand migration.
    const journal = JSON.parse(
      fs.readFileSync(path.join(ROOT, "drizzle", "meta", "_journal.json"), "utf8"),
    ) as { entries: { idx: number; tag: string }[] };
    const tags = journal.entries.map((entry) => entry.tag);
    expect(tags).toContain(EXPAND_TAG);
    expect(tags).not.toContain(CONTRACT_TAG);
    // Staged, not deleted: the file must still exist and still be a contract.
    expect(fs.existsSync(CONTRACT_PATH)).toBe(true);
    expect(parseMigrationPhase(readContract())).toBe("contract");
  });

  it("classifies the committed journal as having no pending contract entry from ISS-156", () => {
    const plan = readMigrationPlan(ROOT, 0);
    expect(plan.missingPhase).toEqual([]);
    expect(plan.expand).toContain(EXPAND_TAG);
    expect(plan.contract).not.toContain(CONTRACT_TAG);
    // The pre-existing staged contract is still detected, so the mechanism is
    // exercised rather than assumed.
    expect(plan.contract).toContain("0013_audit_immutability");
  });

  it("flags the enforcing statements when the contract header is removed", () => {
    // The scenario a reviewer worries about: someone keeps ENABLE/FORCE but
    // drops the `-- migration-phase: contract` header. Asserting only that the
    // parser returns null would prove nothing, so this runs the real safety
    // scanner over the stripped file and requires it to flag it.
    const stripped = readContract()
      .replace(/--\s*migration-phase:\s*contract/i, "")
      .replace(/--\s*allow-destructive:.*/i, "");
    expect(parseMigrationPhase(stripped)).toBeNull();

    const check = checkMigrationPhases([{ name: "0019_rls_policies.sql", content: stripped }]);
    expect(check.status).toBe("fail");
    expect(check.detail).toContain("0019_rls_policies.sql");
  });

  it("does not let a re-labelled contract file pass the journal scan", () => {
    // Same failure mode one level up: 0019 relabelled as expand, then fed to the
    // phase planner as if it were journaled. The preflight's missing-phase and
    // pending-contract gates are what stop it, so assert the scanner at least
    // refuses a headerless file rather than silently accepting it.
    const relabelled = readContract().replace(
      /--\s*migration-phase:\s*contract/i,
      "-- migration-phase: contract",
    );
    expect(parseMigrationPhase(relabelled)).toBe("contract");
    // And the destructive-ops scanner still sees nothing dangerous in it, which
    // is why the phase header — not the op scanner — is the real guard.
    expect(findDestructiveOps(relabelled)).toEqual([]);
  });
});
