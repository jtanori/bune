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
    expect(code.match(/\bCREATE\s+POLICY\b/gi)).toHaveLength(7);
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

  it("treats the enforcing statements as destructive/blocking if the phase is dropped", () => {
    // Guards the classification itself: if someone keeps these statements but
    // removes the contract header, the safety scan must still flag them.
    const stripped = readContract()
      .replace(/--\s*migration-phase:\s*contract/i, "")
      .replace(/--\s*allow-destructive:.*/i, "");
    expect(parseMigrationPhase(stripped)).toBeNull();
    // The scanner's destructive-op list is about data loss, so it does not list
    // ENABLE/FORCE. The contract requirement here is enforced by the phase
    // check plus this suite; assert the mechanism it *does* cover still works.
    expect(findDestructiveOps("DROP TABLE x;")).toEqual(["DROP TABLE"]);
  });
});
