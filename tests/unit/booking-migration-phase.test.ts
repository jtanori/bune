import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readMigrationPlan } from "../../scripts/migrations/plan";
import { parseMigrationPhase } from "../../scripts/check-migration-safety";

const root = process.cwd();
const migrationTag = "0021_booking_valid_time_range";
const migration = fs.readFileSync(path.join(root, "drizzle", `${migrationTag}.sql`), "utf8");

describe("booking overlap migration rollout phase", () => {
  it("gates the write-rejecting constraints as a contract migration", () => {
    expect(parseMigrationPhase(migration)).toBe("contract");
    expect(readMigrationPlan(root, 0).contract).toContain(migrationTag);
  });
});
