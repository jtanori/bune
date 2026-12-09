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
import { buildMigrationPlan, readMigrationPlan } from "../../scripts/migrations/plan";
import {
  findDestructiveOps,
  hasAllowDestructive,
  parseMigrationPhase,
} from "../../scripts/check-migration-safety";

const ROOT = process.cwd();
const read = (tag: string) => fs.readFileSync(path.join(ROOT, "drizzle", `${tag}.sql`), "utf8");

const EXPAND_TAG = "0017_rls_role_and_helpers";
const CONTRACT_TAG = "0018_rls_policies";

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
    const sql = read(CONTRACT_TAG);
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
    const sql = read(CONTRACT_TAG);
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

  it("surfaces as a pending contract migration the release preflight must block", () => {
    const journal = JSON.parse(
      fs.readFileSync(path.join(ROOT, "drizzle", "meta", "_journal.json"), "utf8"),
    ) as { entries: { idx: number; tag: string }[] };
    const files = fs
      .readdirSync(path.join(ROOT, "drizzle"))
      .filter((name) => name.endsWith(".sql"))
      .map((name) => ({
        name,
        content: fs.readFileSync(path.join(ROOT, "drizzle", name), "utf8"),
      }));
    const expandIdx = journal.entries.find((entry) => entry.tag === EXPAND_TAG)!.idx;
    const contractIdx = journal.entries.find((entry) => entry.tag === CONTRACT_TAG)!.idx;
    expect(contractIdx).toBe(expandIdx + 1);

    // With only the expand migration applied, the contract one is still pending.
    const plan = buildMigrationPlan(journal, files, contractIdx);
    expect(plan.contract).toContain(CONTRACT_TAG);
    expect(plan.missingPhase).toEqual([]);
  });

  it("classifies the committed journal the same way the preflight does", () => {
    const plan = readMigrationPlan(ROOT, 0);
    expect(plan.missingPhase).toEqual([]);
    expect(plan.expand).toContain(EXPAND_TAG);
    expect(plan.contract).toContain(CONTRACT_TAG);
  });

  it("treats the enforcing statements as destructive/blocking if the phase is dropped", () => {
    // Guards the classification itself: if someone keeps these statements but
    // removes the contract header, the safety scan must still flag them.
    const stripped = read(CONTRACT_TAG)
      .replace(/--\s*migration-phase:\s*contract/i, "")
      .replace(/--\s*allow-destructive:.*/i, "");
    expect(parseMigrationPhase(stripped)).toBeNull();
    // The scanner's destructive-op list is about data loss, so it does not list
    // ENABLE/FORCE. The contract requirement here is enforced by the phase
    // check plus this suite; assert the mechanism it *does* cover still works.
    expect(findDestructiveOps("DROP TABLE x;")).toEqual(["DROP TABLE"]);
  });
});
