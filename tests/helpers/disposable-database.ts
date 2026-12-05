import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import * as schema from "../../src/infrastructure/db/schema";
import { migrationDatabaseUrl } from "../../src/infrastructure/db/urls";

/** Test-owned LOCAL database, with real migrations/triggers/journal. The caller
 * explicitly requests this fixture; cleanup can drop only the generated DB,
 * never the configured database or any shared application's schema/history. */
export async function createDisposableDatabase() {
  const base = new URL(migrationDatabaseUrl());
  if (
    process.env.NODE_ENV === "production" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)
  ) {
    throw new Error("Disposable fixtures require a local development PostgreSQL instance");
  }
  const name = `iss126_test_${randomUUID().replaceAll("-", "")}`;
  const admin = postgres(base.toString(), { max: 1, onnotice: () => {} });
  try {
    await admin.unsafe(`create database "${name}"`);
  } catch (error) {
    await admin.end({ timeout: 2 });
    throw error;
  }
  base.pathname = `/${name}`;
  base.searchParams.delete("search_path");
  const url = base.toString();
  const client = postgres(url, { max: 4, prepare: false, onnotice: () => {} });
  const connection = drizzle(client, { schema });
  return {
    url,
    client,
    connection,
    async migrateThrough(lastIndex = Number.POSITIVE_INFINITY) {
      const folder = fs.mkdtempSync(path.join(os.tmpdir(), "iss126-migrations-"));
      try {
        const journal = JSON.parse(fs.readFileSync("drizzle/meta/_journal.json", "utf8")) as {
          entries: { idx: number; tag: string }[];
        };
        journal.entries = journal.entries.filter((entry) => entry.idx <= lastIndex);
        fs.mkdirSync(path.join(folder, "meta"));
        fs.writeFileSync(path.join(folder, "meta/_journal.json"), JSON.stringify(journal));
        for (const entry of journal.entries) {
          fs.copyFileSync(`drizzle/${entry.tag}.sql`, path.join(folder, `${entry.tag}.sql`));
        }
        await migrate(connection, { migrationsFolder: folder });
      } finally {
        fs.rmSync(folder, { recursive: true, force: true });
      }
    },
    async close() {
      await client.end({ timeout: 2 });
      if (!/^iss126_test_[a-f0-9]{32}$/.test(name)) throw new Error("Invalid test-owned database");
      try {
        await admin.unsafe(`drop database "${name}" with (force)`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    },
  };
}
