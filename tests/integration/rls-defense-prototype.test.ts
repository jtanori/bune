import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrationDatabaseUrl } from "@/infrastructure/db/urls";
import { createDisposableDatabase } from "../helpers/disposable-database";

// This is a deliberately isolated policy experiment, not an application RLS
// test. It never enables RLS on an application table or configures runtime roles.
// The helper rejects non-local and production databases before creating a DB.
const A = "00000000-0000-4000-8000-000000000001";
const B = "00000000-0000-4000-8000-000000000002";
const role = `iss156_probe_${randomUUID().replaceAll("-", "")}`;
let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
let roleCreated = false;

describe("ISS-156 scoped RLS prototype (real disposable PostgreSQL)", () => {
  beforeAll(async () => {
    fixture = await createDisposableDatabase();
    await fixture.client.unsafe(`CREATE ROLE "${role}" NOLOGIN`);
    roleCreated = true;
    await fixture.client.unsafe(`
      CREATE TABLE rls_probe (user_id uuid NOT NULL, value text NOT NULL);
      INSERT INTO rls_probe VALUES ('${A}', 'A'), ('${B}', 'B');
      ALTER TABLE rls_probe ENABLE ROW LEVEL SECURITY;
      ALTER TABLE rls_probe FORCE ROW LEVEL SECURITY;
      GRANT SELECT, INSERT, UPDATE ON rls_probe TO "${role}";
      CREATE POLICY owner_scope ON rls_probe TO "${role}"
        USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)
        WITH CHECK (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid);
    `);
  });

  afterAll(async () => {
    // Roles are cluster-wide. First drop the test-owned database, then drop only
    // the random role this suite created; never drop any pre-existing role.
    if (fixture) await fixture.close();
    if (roleCreated) {
      if (!/^iss156_probe_[a-f0-9]{32}$/.test(role)) throw new Error("Invalid test-owned role");
      const admin = postgres(migrationDatabaseUrl(), { max: 1 });
      try {
        await admin.unsafe(`DROP ROLE "${role}"`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    }
  });

  it("denies access without context and isolates A and B in separate transactions", async () => {
    const firstPid = await fixture.client.begin(async (tx) => {
      await tx.unsafe(`SET LOCAL ROLE "${role}"`);
      expect(await tx`SELECT value FROM rls_probe`).toHaveLength(0);
      await tx`SELECT set_config('app.user_id', ${A}, true)`;
      expect((await tx`SELECT value FROM rls_probe`).map((row) => row.value)).toEqual(["A"]);
      return (await tx`SELECT pg_backend_pid() AS pid`)[0]!.pid;
    });
    await fixture.client.begin(async (tx) => {
      expect((await tx`SELECT pg_backend_pid() AS pid`)[0]!.pid).toBe(firstPid);
      await tx.unsafe(`SET LOCAL ROLE "${role}"`);
      expect(await tx`SELECT value FROM rls_probe`).toHaveLength(0);
      await tx`SELECT set_config('app.user_id', ${B}, true)`;
      expect((await tx`SELECT value FROM rls_probe`).map((row) => row.value)).toEqual(["B"]);
    });
  });

  it("rejects an insert for another user", async () => {
    await expect(
      fixture.client.begin(async (tx) => {
        await tx.unsafe(`SET LOCAL ROLE "${role}"`);
        await tx`SELECT set_config('app.user_id', ${A}, true)`;
        await tx`INSERT INTO rls_probe (user_id, value) VALUES (${B}, 'not allowed')`;
      }),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("documents that arbitrary SQL can impersonate another identity", async () => {
    await fixture.client.begin(async (tx) => {
      await tx.unsafe(`SET LOCAL ROLE "${role}"`);
      await tx`SELECT set_config('app.user_id', ${A}, true)`;
      await tx`SELECT set_config('app.user_id', ${B}, true)`;
      expect((await tx`SELECT value FROM rls_probe`).map((row) => row.value)).toEqual(["B"]);
    });
  });
});
