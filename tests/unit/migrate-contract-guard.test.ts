import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  isLocalDatabaseUrl,
  pendingContractMigrations,
  shouldBlockContractMigration,
} from "@/infrastructure/db/migrate";

describe("contract migration guard", () => {
  it("treats only loopback hosts as local", () => {
    expect(isLocalDatabaseUrl("postgresql://u@localhost/db")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u@127.0.0.1:5432/db")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u@[::1]:5432/db")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u@ep-cool.neon.tech/db")).toBe(false);
    expect(isLocalDatabaseUrl("not a url")).toBe(false);
  });

  it("lists pending contract migrations from the journal", () => {
    const root = process.cwd();
    const journal = JSON.parse(
      fs.readFileSync(path.join(root, "drizzle", "meta", "_journal.json"), "utf8"),
    ) as { entries: { idx: number; tag: string }[] };
    const last = journal.entries.at(-1)!.idx;

    // Derived from the journal, not hard-coded: a new contract migration is
    // exactly what this guard exists to catch, so adding one must not require
    // editing the assertion. 0013 is the staged audit contract migration.
    const all = pendingContractMigrations(root, 0);
    expect(all).toContain("0013_audit_immutability");
    // Expand migrations are never listed, even though they are pending too.
    expect(all).not.toContain("0018_rls_role_and_helpers");
    // ISS-156's enforcing migration is staged outside drizzle/ on purpose (it
    // would block every release if journaled), so this guard cannot see it.
    expect(all).not.toContain("0019_rls_policies");

    // Applied *past* the audit contract while later migrations are still
    // pending: the guard must stop reporting it. Without this case, a guard that
    // reported every contract migration until the entire journal was applied
    // would still pass the two assertions above.
    const audit = journal.entries.find((entry) => entry.tag === "0013_audit_immutability")!;
    expect(audit.idx).toBeLessThan(last);
    expect(pendingContractMigrations(root, audit.idx + 1)).not.toContain("0013_audit_immutability");

    // Applied through the end of the journal: nothing pending.
    expect(pendingContractMigrations(root, last + 1)).toEqual([]);
  });

  it("allows contract migrations on a provably fresh non-local database", () => {
    const pending = ["0013_audit_immutability"];
    const base = { pending, isLocal: false, freshEmpty: false, allowContract: false };

    expect(shouldBlockContractMigration(base)).toBe(true);
    expect(shouldBlockContractMigration({ ...base, freshEmpty: true })).toBe(false);
    expect(shouldBlockContractMigration({ ...base, isLocal: true })).toBe(false);
    expect(shouldBlockContractMigration({ ...base, allowContract: true })).toBe(false);
    expect(shouldBlockContractMigration({ ...base, pending: [] })).toBe(false);
  });
});
