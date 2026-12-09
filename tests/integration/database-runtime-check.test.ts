import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { inspectRuntimeDatabase } from "../../scripts/security/database-runtime-check";
import { migrationDatabaseUrl } from "@/infrastructure/db/urls";
import { createDisposableDatabase } from "../helpers/disposable-database";

const name = `dbcheck_${randomUUID().replaceAll("-", "")}`;
// Generated, not literal: CI Postgres authenticates host connections with a
// password, and a credential-shaped literal would trip the secret scanner.
const rolePassword = randomUUID();
let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
let restricted: postgres.Sql;
let roleCreated = false;

describe("read-only runtime database check", () => {
  beforeAll(async () => {
    fixture = await createDisposableDatabase();
    await fixture.migrateThrough();
    await fixture.client.unsafe(
      `CREATE ROLE "${name}" LOGIN PASSWORD '${rolePassword}' NOSUPERUSER NOBYPASSRLS`,
    );
    roleCreated = true;
    const url = new URL(fixture.url);
    url.username = name;
    url.password = rolePassword;
    restricted = postgres(url.toString(), { max: 1 });
  });
  afterAll(async () => {
    if (restricted) await restricted.end({ timeout: 2 });
    if (fixture) await fixture.close();
    if (roleCreated) {
      if (!/^dbcheck_[a-f0-9]{32}$/.test(name)) throw new Error("invalid fixture role");
      const admin = postgres(migrationDatabaseUrl(), { max: 1 });
      try {
        await admin.unsafe(`DROP ROLE "${name}"`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    }
  });
  it("detects elevated owner and missing RLS on real migrated tables", async () => {
    const result = await inspectRuntimeDatabase(fixture.client);
    expect(result.role.superuser).toBe(true);
    expect(result.tables).toHaveLength(7);
    // Only journaled migrations run here. ISS-156's enforcing migration is
    // staged outside drizzle/ (a journaled contract migration would block every
    // release), so the tables are still unprotected — which is exactly the
    // finding this check reports.
    expect(result.tables.every((table) => !table.rls && table.owner_or_member)).toBe(true);
    expect(result.audit?.can_update).toBe(true);
    expect(result.certificateVerification).toBe("not verified");
  });
  it("detects effective audit update grant for a restricted login", async () => {
    let result = await inspectRuntimeDatabase(restricted);
    expect(result.role.superuser).toBe(false);
    expect(result.audit?.can_update).toBe(false);
    await fixture.client.unsafe(`GRANT UPDATE ON public.admin_audit_log TO "${name}"`);
    result = await inspectRuntimeDatabase(restricted);
    expect(result.audit?.can_update).toBe(true);
    expect(result.audit?.can_delete).toBe(false);
  });
});
