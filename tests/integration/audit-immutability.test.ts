import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrationDatabaseUrl } from "@/infrastructure/db/urls";
import { createDisposableDatabase } from "../helpers/disposable-database";

const role = `audit_probe_${randomUUID().replaceAll("-", "")}`;
// Generated, not literal: CI Postgres authenticates host connections with a
// password, and a credential-shaped literal would trip the secret scanner.
const rolePassword = randomUUID();
const ownerRole = `audit_owner_${randomUUID().replaceAll("-", "")}`;
let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
let restricted: postgres.Sql;
let roleCreated = false;
let ownerCreated = false;
let actor: string;
let entry: string;

describe("contract audit guard with a real non-owner runtime role", () => {
  beforeAll(async () => {
    fixture = await createDisposableDatabase();
    // Prove old data and normal inserts survive applying the contract migration.
    await fixture.migrateThrough(11);
    actor = (
      await fixture.client`INSERT INTO users (email, role) VALUES ('audit-test@example.test', 'customer') RETURNING id`
    )[0]!.id as string;
    entry = (
      await fixture.client`INSERT INTO admin_audit_log (actor_user_id, action, entity_type) VALUES (${actor}, 'test.before', 'test') RETURNING id`
    )[0]!.id as string;
    await fixture.migrateThrough();
    await fixture.client.unsafe(
      `CREATE ROLE "${role}" LOGIN PASSWORD '${rolePassword}' NOSUPERUSER NOBYPASSRLS`,
    );
    roleCreated = true;
    await fixture.client.unsafe(`CREATE ROLE "${ownerRole}" NOLOGIN NOSUPERUSER NOBYPASSRLS`);
    ownerCreated = true;
    await fixture.client.unsafe(`ALTER TABLE admin_audit_log OWNER TO "${ownerRole}"`);
    // Deliberately overgrant mutation to show the trigger, not the grant, is
    // responsible for denial. Production must separately revoke these rights.
    await fixture.client.unsafe(
      `GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON admin_audit_log TO "${role}"`,
    );
    await fixture.client.unsafe(`GRANT SELECT, DELETE ON users TO "${role}"`);
    const url = new URL(fixture.url);
    url.username = role;
    url.password = rolePassword;
    restricted = postgres(url.toString(), { max: 1 });
  });
  afterAll(async () => {
    if (restricted) await restricted.end({ timeout: 2 });
    if (fixture) await fixture.close();
    if (roleCreated) {
      if (!/^audit_probe_[a-f0-9]{32}$/.test(role)) throw new Error("invalid fixture role");
      const admin = postgres(migrationDatabaseUrl(), { max: 1 });
      try {
        await admin.unsafe(`DROP ROLE "${role}"`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    }
    if (ownerCreated) {
      if (!/^audit_owner_[a-f0-9]{32}$/.test(ownerRole))
        throw new Error("invalid owner fixture role");
      const admin = postgres(migrationDatabaseUrl(), { max: 1 });
      try {
        await admin.unsafe(`DROP ROLE "${ownerRole}"`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    }
  });
  it("preserves prior history and allows normal audit insertion", async () => {
    expect(await restricted`SELECT id FROM admin_audit_log WHERE id = ${entry}`).toHaveLength(1);
    const inserted =
      await restricted`INSERT INTO admin_audit_log (action, entity_type) VALUES ('test.after', 'test') RETURNING id`;
    expect(inserted).toHaveLength(1);
  });
  it("rejects direct update, actor nulling, delete and truncate despite grants", async () => {
    await expect(
      restricted`UPDATE admin_audit_log SET action = 'tampered' WHERE id = ${entry}`,
    ).rejects.toMatchObject({ code: "55000" });
    await expect(
      restricted`UPDATE admin_audit_log SET actor_user_id = NULL WHERE id = ${entry}`,
    ).rejects.toMatchObject({ code: "55000" });
    await expect(restricted`DELETE FROM admin_audit_log WHERE id = ${entry}`).rejects.toMatchObject(
      { code: "55000" },
    );
    await expect(restricted`TRUNCATE admin_audit_log`).rejects.toMatchObject({ code: "55000" });
  });
  it("allows the existing user-deletion FK action without changing other fields", async () => {
    await restricted`DELETE FROM users WHERE id = ${actor}`;
    const [row] =
      await restricted`SELECT actor_user_id, action, entity_type FROM admin_audit_log WHERE id = ${entry}`;
    expect(row).toMatchObject({ actor_user_id: null, action: "test.before", entity_type: "test" });
  });
  it("documents that cluster superusers can still alter records", async () => {
    await fixture.client`UPDATE admin_audit_log SET action = 'superuser-change' WHERE id = ${entry}`;
    const [row] = await fixture.client`SELECT action FROM admin_audit_log WHERE id = ${entry}`;
    expect(row?.action).toBe("superuser-change");
  });
});
