import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readMigrationPlan } from "../../scripts/migrations/plan";
import { parseMigrationPhase } from "../../scripts/check-migration-safety";

const root = process.cwd();
const migrationTag = "0021_booking_valid_time_range";
const migrationPath = path.join(root, "drizzle", `${migrationTag}.sql`);
// A product-only release candidate (#33) intentionally omits the contract.
const present = fs.existsSync(migrationPath);

describe.skipIf(!present)("booking overlap migration rollout phase", () => {
  it("gates the write-rejecting constraints as a contract migration", () => {
    const migration = fs.readFileSync(migrationPath, "utf8");
    expect(parseMigrationPhase(migration)).toBe("contract");
    expect(readMigrationPlan(root, 0).contract).toContain(migrationTag);
  });
});
