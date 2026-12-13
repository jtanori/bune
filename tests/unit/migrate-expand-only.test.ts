import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  selectExpandOnlyEntries,
  shouldRefuseExpandOnly,
} from "../../src/infrastructure/db/migrate";

const roots: string[] = [];

function migrationRoot(entries: { tag: string; phase?: "expand" | "contract" }[]): string {
  const root = mkdtempSync(path.join(tmpdir(), "expand-only-"));
  roots.push(root);
  mkdirSync(path.join(root, "drizzle", "meta"), { recursive: true });
  for (const entry of entries) {
    writeFileSync(
      path.join(root, "drizzle", `${entry.tag}.sql`),
      entry.phase ? `-- migration-phase: ${entry.phase}\n` : "select 1;\n",
    );
  }
  writeFileSync(
    path.join(root, "drizzle", "meta", "_journal.json"),
    JSON.stringify({
      version: "7",
      dialect: "postgresql",
      entries: entries.map((entry, idx) => ({ idx, version: "7", when: idx, tag: entry.tag })),
    }),
  );
  return root;
}

function readJournal(root: string) {
  return JSON.parse(readFileSync(path.join(root, "drizzle", "meta", "_journal.json"), "utf8")) as {
    entries: { idx: number; tag: string }[];
  };
}

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe("Unit: expand-only migration selection", () => {
  it("keeps everything before the first pending contract and defers the rest", () => {
    const root = migrationRoot([
      { tag: "0000_expand", phase: "expand" },
      { tag: "0001_contract", phase: "contract" },
    ]);
    const selection = selectExpandOnlyEntries(readJournal(root), root, 1);
    expect(selection.entries.map((entry) => entry.tag)).toEqual(["0000_expand"]);
    expect(selection.deferred).toEqual(["0001_contract"]);
  });

  it("applies the whole journal when no contract is pending", () => {
    const root = migrationRoot([
      { tag: "0000_expand", phase: "expand" },
      { tag: "0001_contract", phase: "contract" },
    ]);
    const selection = selectExpandOnlyEntries(readJournal(root), root, 2);
    expect(selection.entries.map((entry) => entry.tag)).toEqual(["0000_expand", "0001_contract"]);
    expect(selection.deferred).toEqual([]);
  });

  it("refuses to skip an expand that sits after the contract", () => {
    const root = migrationRoot([
      { tag: "0000_expand", phase: "expand" },
      { tag: "0001_contract", phase: "contract" },
      { tag: "0002_late", phase: "expand" },
    ]);
    expect(() => selectExpandOnlyEntries(readJournal(root), root, 0)).toThrow(
      /cannot cross contract/,
    );
  });

  it("fails closed on an ambiguous database with no recorded migrations", () => {
    expect(shouldRefuseExpandOnly({ expandOnly: true, applied: 0, freshEmpty: false })).toBe(true);
    // A verified fresh install still applies the whole chain as its schema.
    expect(shouldRefuseExpandOnly({ expandOnly: true, applied: 0, freshEmpty: true })).toBe(false);
    expect(shouldRefuseExpandOnly({ expandOnly: true, applied: 21, freshEmpty: false })).toBe(
      false,
    );
    expect(shouldRefuseExpandOnly({ expandOnly: false, applied: 0, freshEmpty: false })).toBe(
      false,
    );
  });
});
