import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function read(relativePath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relativePath), "utf8");
}

describe("Unit: migration paths consume the direct URL helper (DBM-AC-05)", () => {
  const migrationConsumers = [
    "src/infrastructure/db/migrate.ts",
    "drizzle.config.ts",
    "scripts/check-migration-safety.ts",
  ];

  it.each(migrationConsumers)("%s imports migrationDatabaseUrl", (relativePath) => {
    expect(read(relativePath)).toContain("migrationDatabaseUrl");
  });

  it.each(migrationConsumers)("%s does not read the runtime URL directly", (relativePath) => {
    expect(read(relativePath)).not.toContain("process.env.DATABASE_URL");
  });
});

describe("Unit: runtime client consumes the runtime URL helper (DBM-AC-03/04)", () => {
  const client = read("src/infrastructure/db/client.ts");

  it("imports runtimeDatabaseUrl and resolveDatabaseClientOptions", () => {
    expect(client).toContain("runtimeDatabaseUrl");
    expect(client).toContain("resolveDatabaseClientOptions");
  });

  it("does not read DATABASE_URL directly", () => {
    expect(client).not.toContain("process.env.DATABASE_URL");
  });
});
