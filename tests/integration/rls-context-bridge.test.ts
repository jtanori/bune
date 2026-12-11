import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/infrastructure/db/schema";
import {
  withUserRlsContext,
  withUserRlsContextBridge,
  withUserRlsContextBridgeInTransaction,
} from "@/infrastructure/db/rls-context";
import { migrationDatabaseUrl } from "@/infrastructure/db/urls";
import { createDisposableDatabase } from "../helpers/disposable-database";

const role = `rls_bridge_${randomUUID().replaceAll("-", "")}`;
const rolePassword = randomUUID();
const a = randomUUID();
const b = randomUUID();
let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
let bridgeClient: postgres.Sql;
let bridgeDb: ReturnType<typeof drizzle<typeof schema>>;
let roleCreated = false;

describe("explicit pre-enforcement user context bridge", () => {
  beforeAll(async () => {
    fixture = await createDisposableDatabase();
    await fixture.migrateThrough();
    await fixture.client`INSERT INTO users (id, email, role) VALUES (${a}, 'bridge-a@example.test', 'customer'), (${b}, 'bridge-b@example.test', 'customer')`;
    await fixture.client`INSERT INTO orders (user_id, order_number, subtotal_in_cents, total_in_cents) VALUES (${a}, 'BRIDGE-A', 1, 1), (${b}, 'BRIDGE-B', 1, 1)`;

    await fixture.client.unsafe(
      `CREATE ROLE "${role}" LOGIN PASSWORD '${rolePassword}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE`,
    );
    roleCreated = true;
    await fixture.client.unsafe(
      `GRANT CONNECT ON DATABASE "${new URL(fixture.url).pathname.slice(1)}" TO "${role}"`,
    );
    await fixture.client.unsafe(`GRANT USAGE ON SCHEMA public TO "${role}"`);
    await fixture.client.unsafe(`GRANT SELECT ON orders TO "${role}"`);

    const url = new URL(fixture.url);
    url.username = role;
    url.password = rolePassword;
    bridgeClient = postgres(url.toString(), { max: 2, prepare: false });
    bridgeDb = drizzle(bridgeClient, { schema });
  });

  afterAll(async () => {
    if (bridgeClient) await bridgeClient.end({ timeout: 2 });
    if (fixture) await fixture.close();
    if (roleCreated) {
      if (!/^rls_bridge_[a-f0-9]{32}$/.test(role)) throw new Error("invalid fixture role");
      const admin = postgres(migrationDatabaseUrl(), { max: 1 });
      try {
        await admin.unsafe(`DROP ROLE "${role}"`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    }
  });

  it("sets transaction-local identity while requiring app-level row predicates", async () => {
    const result = await withUserRlsContextBridge(bridgeDb, a, async (tx) => {
      const rows = await tx.execute<{
        current_user: string;
        context_user_id: string;
        order_number: string;
      }>(sql`
        SELECT current_user,
          current_setting('app.user_id', true) AS context_user_id,
          order_number
        FROM orders WHERE user_id = ${a}::uuid
      `);
      return rows;
    });

    expect(result.map((row) => row.order_number)).toEqual(["BRIDGE-A"]);
    expect(result[0]?.context_user_id).toBe(a);
    expect(result[0]?.current_user).toBe(role);

    const outsideTransaction = await bridgeClient`
      SELECT current_setting('app.user_id', true) AS context_user_id
    `;
    expect(outsideTransaction[0]?.context_user_id || "").toBe("");
  });

  it("clears bridge context inside a caller-owned transaction", async () => {
    const result = await bridgeDb.transaction(async (outerTx) => {
      const scoped = await withUserRlsContextBridgeInTransaction(outerTx, a, async (tx) =>
        tx.execute<{ context_user_id: string; order_number: string }>(sql`
          SELECT current_setting('app.user_id', true) AS context_user_id, order_number
          FROM orders WHERE user_id = ${a}::uuid
        `),
      );
      const afterScope = await outerTx.execute<{ context_user_id: string | null }>(sql`
        SELECT current_setting('app.user_id', true) AS context_user_id
      `);
      return { scoped, afterScope };
    });

    expect(result.scoped.map((row) => row.order_number)).toEqual(["BRIDGE-A"]);
    expect(result.scoped[0]?.context_user_id).toBe(a);
    expect(result.afterScope[0]?.context_user_id || "").toBe("");
  });

  it("rejects overlapping bridge scopes on the same caller-owned transaction", async () => {
    await bridgeDb.transaction(async (outerTx) => {
      let entered!: () => void;
      let release!: () => void;
      const started = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      const first = withUserRlsContextBridgeInTransaction(outerTx, a, async () => {
        entered();
        await hold;
      });
      await started;
      await expect(
        withUserRlsContextBridgeInTransaction(outerTx, b, async () => 1),
      ).rejects.toThrow(
        "Concurrent RLS scopes on the same caller-owned transaction are not supported",
      );
      release();
      await first;
      await expect(withUserRlsContextBridgeInTransaction(outerTx, b, async () => b)).resolves.toBe(
        b,
      );
    });
  });

  it("does not let bridge mode operate after enforcement begins", async () => {
    await expect(withUserRlsContext(bridgeDb, a, async () => 1)).rejects.toThrow(
      "RLS runtime context unavailable",
    );

    await fixture.client`ALTER TABLE carts ENABLE ROW LEVEL SECURITY`;
    try {
      await expect(withUserRlsContextBridge(bridgeDb, a, async () => 1)).rejects.toThrow(
        "RLS runtime context unavailable",
      );
    } finally {
      await fixture.client`ALTER TABLE carts DISABLE ROW LEVEL SECURITY`;
    }
  });
});
