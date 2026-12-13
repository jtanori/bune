import { describe, expect, it } from "vitest";
import {
  hasAppliedContractMigration,
  releaseDir,
  type ReleaseState,
} from "../../scripts/deploy/state";

const state = (patch: Partial<ReleaseState> = {}): ReleaseState => ({
  tag: "v0.1.0",
  sha: "abc123",
  startedAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  ...patch,
});

describe("release migration state", () => {
  it("rejects path separators and traversal in release tags", () => {
    expect(() => releaseDir("../outside")).toThrow(/unsupported path characters/);
    expect(() => releaseDir("v1.2.3")).not.toThrow();
  });

  it("allows compatibility rollback while a contract migration is explicitly deferred", () => {
    expect(
      hasAppliedContractMigration(
        state({
          contractMigrationStatus: "deferred",
          migrationPlan: { contract: ["0021_booking_valid_time_range"] },
        }),
      ),
    ).toBe(false);
  });

  it("blocks rollback while a contract migration is applying or applied", () => {
    expect(hasAppliedContractMigration(state({ contractMigrationStatus: "applying" }))).toBe(true);
    expect(hasAppliedContractMigration(state({ contractMigrationStatus: "applied" }))).toBe(true);
  });

  it("keeps legacy release records conservative", () => {
    expect(hasAppliedContractMigration(state({ migrationPlan: { contract: ["0013"] } }))).toBe(
      true,
    );
    expect(hasAppliedContractMigration(state({ migrationPlan: { contract: [] } }))).toBe(false);
  });
});
