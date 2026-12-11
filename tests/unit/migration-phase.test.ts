import { describe, expect, it } from "vitest";
import { buildMigrationPlan } from "../../scripts/migrations/plan";

const journal = {
  entries: Array.from({ length: 9 }, (_, idx) => ({
    idx,
    tag: `${String(idx).padStart(4, "0")}_m${idx}`,
  })),
};

const sqlFiles = journal.entries.map((entry) => ({
  name: `${entry.tag}.sql`,
  content:
    entry.idx === 6
      ? "-- migration-phase: expand\nselect 1;"
      : entry.idx === 7
        ? "-- migration-phase: contract\nselect 1;"
        : entry.idx === 8
          ? "select 1;"
          : "create table ignored ();",
}));

const legacy = new Set(journal.entries.slice(0, 6).map((entry) => entry.tag));

describe("Unit: migration phase plan (REL2-AC-04)", () => {
  it("classifies pending expand and contract migrations and flags missing phases", () => {
    const plan = buildMigrationPlan(journal, sqlFiles, 6, legacy);
    expect(plan.applied).toBe(6);
    expect(plan.journalCount).toBe(9);
    expect(plan.pending).toEqual(["0006_m6", "0007_m7", "0008_m8"]);
    expect(plan.expand).toEqual(["0006_m6"]);
    expect(plan.contract).toEqual(["0007_m7"]);
    expect(plan.missingPhase).toEqual(["0008_m8"]);
  });

  it("grandfathers legacy migrations as expand when none are applied", () => {
    const plan = buildMigrationPlan(journal, sqlFiles, 0, legacy);
    expect(plan.expand).toEqual([
      "0000_m0",
      "0001_m1",
      "0002_m2",
      "0003_m3",
      "0004_m4",
      "0005_m5",
      "0006_m6",
    ]);
    expect(plan.contract).toEqual(["0007_m7"]);
    expect(plan.missingPhase).toEqual(["0008_m8"]);
  });

  it("keeps missing-phase failures even after the migration is applied", () => {
    const plan = buildMigrationPlan(journal, sqlFiles, 9, legacy);
    expect(plan.pending).toEqual([]);
    expect(plan.expand).toEqual([]);
    expect(plan.contract).toEqual([]);
    expect(plan.missingPhase).toEqual(["0008_m8"]);
  });

  it("keeps same-prefix migration tags ordered by journal index and blocks app-first until expand is applied", () => {
    const collisionJournal = {
      entries: [
        { idx: 21, tag: "0021_product_variant_sku_lower_unique" },
        { idx: 22, tag: "0021_booking_valid_time_range" },
      ],
    };
    const collisionFiles = [
      {
        name: "0021_product_variant_sku_lower_unique.sql",
        content: "-- migration-phase: expand\\nselect 1;",
      },
      {
        name: "0021_booking_valid_time_range.sql",
        content: "-- migration-phase: contract\\nselect 1;",
      },
    ];

    expect(buildMigrationPlan(collisionJournal, collisionFiles, 21, new Set())).toMatchObject({
      pending: ["0021_product_variant_sku_lower_unique", "0021_booking_valid_time_range"],
      expand: ["0021_product_variant_sku_lower_unique"],
      contract: ["0021_booking_valid_time_range"],
    });
    expect(buildMigrationPlan(collisionJournal, collisionFiles, 22, new Set())).toMatchObject({
      pending: ["0021_booking_valid_time_range"],
      expand: [],
      contract: ["0021_booking_valid_time_range"],
    });
  });

  it("returns an empty plan when everything is applied and annotated", () => {
    const cleanJournal = {
      entries: [
        { idx: 0, tag: "0000_legacy" },
        { idx: 1, tag: "0001_expand" },
      ],
    };
    const cleanFiles = [
      { name: "0000_legacy.sql", content: "select 1;" },
      { name: "0001_expand.sql", content: "-- migration-phase: expand\nselect 1;" },
    ];
    const plan = buildMigrationPlan(cleanJournal, cleanFiles, 2, new Set(["0000_legacy"]));
    expect(plan).toEqual({
      applied: 2,
      journalCount: 2,
      pending: [],
      expand: [],
      contract: [],
      missingPhase: [],
    });
  });
});
