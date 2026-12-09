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
    // 0012 is expand; 0013 is the staged audit contract migration.
    expect(pendingContractMigrations(root, 11)).toEqual(["0013_audit_immutability"]);
    expect(pendingContractMigrations(root, 14)).toEqual([]);
  });
});
