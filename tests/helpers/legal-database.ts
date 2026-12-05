import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "@/infrastructure/db/schema";
import { migrationDatabaseUrl } from "@/infrastructure/db/urls";

/** Disposable test-owned schema, visible to CLI subprocesses. Never target a
 * remote/production DB, clear public tables, or disable immutable-history guards.
 * LIKE copies canonical columns/indexes, not triggers: trigger proofs use rollback
 * transactions on the real migrated tables in legal-admin/legal-documents tests. */
export async function createLegalDatabaseFixture() {
  const base = new URL(migrationDatabaseUrl());
  if (!["localhost", "127.0.0.1", "[::1]"].includes(base.hostname)) {
    throw new Error("Legal fixture requires an explicitly local development database");
  }
  const name = `iss126_fixture_${randomUUID().replaceAll("-", "")}`;
  const admin = postgres(base.toString(), { max: 1, onnotice: () => {} });
  await admin.unsafe(`create schema "${name}"`);
  for (const table of [
    "legal_settings",
    "legal_documents",
    "legal_document_versions",
    "admin_audit_log",
  ]) {
    await admin.unsafe(`create table "${name}"."${table}" (like public."${table}" including all)`);
  }
  base.searchParams.set("search_path", name);
  const url = base.toString();
  const client = postgres(url, { max: 4, prepare: false, onnotice: () => {} });
  const connection = drizzle(client, { schema });
  return {
    connection,
    client,
    url,
    async close() {
      await client.end();
      if (!/^iss126_fixture_[a-f0-9]{32}$/.test(name)) throw new Error("Invalid test-owned schema");
      // Only the schema created by this fixture is removed; no application rows.
      await admin.unsafe(`drop schema "${name}" cascade`);
      await admin.end();
    },
  };
}
