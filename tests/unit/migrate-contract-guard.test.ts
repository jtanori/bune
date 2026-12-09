import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isLocalDatabaseUrl, pendingContractMigrations } from "@/infrastructure/db/migrate";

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
    // editing the assertion. Both staged contract migrations are still pending
    // against a database that has applied nothing.
    const all = pendingContractMigrations(root, 0);
    expect(all).toContain("0013_audit_immutability");
    expect(all).toContain("0018_rls_policies");
    // Expand migrations are never listed, even though they are pending too.
    expect(all).not.toContain("0017_rls_role_and_helpers");

    // Applied through the end of the journal: nothing pending.
    expect(pendingContractMigrations(root, last + 1)).toEqual([]);
  });
});
