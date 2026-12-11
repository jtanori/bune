import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/infrastructure/db/schema";
import {
  withUserRlsContext,
  withUserRlsContextInTransaction,
} from "@/infrastructure/db/rls-context";
import { migrationDatabaseUrl } from "@/infrastructure/db/urls";
import { createDisposableDatabase } from "../helpers/disposable-database";

const role = `rls_context_${randomUUID().replaceAll("-", "")}`;
// CI Postgres authenticates host connections with a password (scram), so the
// fixture role needs one. Generate it instead of writing a credential literal.
const rolePassword = randomUUID();
const a = randomUUID();
const b = randomUUID();
let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
let client: postgres.Sql;
let scopedDb: ReturnType<typeof drizzle<typeof schema>>;
let roleCreated = false;

describe("future RLS transaction context on isolated application tables", () => {
  beforeAll(async () => {
    fixture = await createDisposableDatabase();
    await fixture.migrateThrough();
    await fixture.client`INSERT INTO users (id, email, role) VALUES (${a}, 'rls-a@example.test', 'customer'), (${b}, 'rls-b@example.test', 'customer')`;
    await fixture.client`INSERT INTO orders (user_id, order_number, subtotal_in_cents, total_in_cents) VALUES (${a}, 'RLS-A', 1, 1), (${b}, 'RLS-B', 1, 1)`;
    await fixture.client.unsafe(
      `CREATE ROLE "${role}" LOGIN PASSWORD '${rolePassword}' NOSUPERUSER NOBYPASSRLS`,
    );
    roleCreated = true;
    for (const table of [
      "orders",
      "order_items",
      "bookings",
      "deliverables",
      "carts",
      "cart_items",
      "sessions",
    ]) {
      await fixture.client.unsafe(
        `ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY; ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`,
      );
    }
    await fixture.client.unsafe(`GRANT SELECT ON orders TO "${role}"`);
    await fixture.client.unsafe(
      `CREATE POLICY rls_test ON orders TO "${role}" USING (user_id = NULLIF(current_setting('app.user_id', true), '')::uuid)`,
    );
    const url = new URL(fixture.url);
    url.username = role;
    url.password = rolePassword;
    client = postgres(url.toString(), { max: 2, prepare: false });
    scopedDb = drizzle(client, { schema });
  });
  afterAll(async () => {
    if (client) await client.end({ timeout: 2 });
    if (fixture) await fixture.close();
    if (roleCreated) {
      if (!/^rls_context_[a-f0-9]{32}$/.test(role)) throw new Error("invalid fixture role");
      const admin = postgres(migrationDatabaseUrl(), { max: 1 });
      try {
        await admin.unsafe(`DROP ROLE "${role}"`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    }
  });
  it("rejects malformed identity and privileged connection", async () => {
    await expect(withUserRlsContext(scopedDb, "bad", async () => 1)).rejects.toThrow(
      "Invalid RLS identity",
    );
    await expect(withUserRlsContext(fixture.connection, a, async () => 1)).rejects.toThrow(
      "RLS runtime context unavailable",
    );
  });
  it("scopes parallel transactions and clears context after commit and rollback", async () => {
    const read = (id: string) =>
      withUserRlsContext(scopedDb, id, async (tx) => {
        const rows = await tx.execute<{ order_number: string }>(
          sql`SELECT order_number FROM orders ORDER BY order_number`,
        );
        return rows.map((row) => row.order_number);
      });
    expect(await Promise.all([read(a), read(b)])).toEqual([["RLS-A"], ["RLS-B"]]);
    await expect(
      withUserRlsContext(scopedDb, a, async () => {
        throw new Error("rollback");
      }),
    ).rejects.toThrow("rollback");
    expect(await read(b)).toEqual(["RLS-B"]);
    const values = await client`SELECT current_setting('app.user_id', true) AS value`;
    expect(values[0]?.value || "").toBe("");
  });
  it("scopes and clears context inside a caller-owned transaction", async () => {
    const result = await scopedDb.transaction(async (outerTx) => {
      const scopedRows = await withUserRlsContextInTransaction(outerTx, a, async (tx) =>
        tx.execute<{ order_number: string; context_user_id: string }>(sql`
          SELECT order_number,
            current_setting('app.user_id', true) AS context_user_id
          FROM orders ORDER BY order_number
        `),
      );
      const outsideScope = await outerTx.execute<{ context_user_id: string | null }>(sql`
        SELECT current_setting('app.user_id', true) AS context_user_id
      `);
      const rowsWithoutContext = await outerTx.execute<{ order_number: string }>(
        sql`SELECT order_number FROM orders`,
      );
      return { scopedRows, outsideScope, rowsWithoutContext };
    });

    expect(result.scopedRows.map((row) => row.order_number)).toEqual(["RLS-A"]);
    expect(result.scopedRows[0]?.context_user_id).toBe(a);
    expect(result.outsideScope[0]?.context_user_id || "").toBe("");
    expect(result.rowsWithoutContext).toEqual([]);

    await scopedDb.transaction(async (outerTx) => {
      await expect(
        withUserRlsContextInTransaction(outerTx, a, async () => {
          throw new Error("savepoint rollback");
        }),
      ).rejects.toThrow("savepoint rollback");
      const afterRollback = await outerTx.execute<{ context_user_id: string | null }>(sql`
        SELECT current_setting('app.user_id', true) AS context_user_id
      `);
      expect(afterRollback[0]?.context_user_id || "").toBe("");
    });
  });

  it("rejects overlapping scopes on the same caller-owned transaction", async () => {
    await scopedDb.transaction(async (outerTx) => {
      let entered!: () => void;
      let release!: () => void;
      const started = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const hold = new Promise<void>((resolve) => {
        release = resolve;
      });
      const first = withUserRlsContextInTransaction(outerTx, a, async () => {
        entered();
        await hold;
      });
      await started;
      await expect(withUserRlsContextInTransaction(outerTx, b, async () => 1)).rejects.toThrow(
        "Concurrent RLS scopes on the same caller-owned transaction are not supported",
      );
      release();
      await first;
      await expect(withUserRlsContextInTransaction(outerTx, b, async () => b)).resolves.toBe(b);
    });
  });

  it("rejects a connection with leftover session context", async () => {
    const url = new URL(fixture.url);
    url.username = role;
    url.password = rolePassword;
    const single = postgres(url.toString(), { max: 1, prepare: false });
    try {
      await single`SELECT set_config('app.user_id', ${a}, false)`;
      await expect(
        withUserRlsContext(drizzle(single, { schema }), b, async () => 1),
      ).rejects.toThrow("RLS runtime context unavailable");
    } finally {
      await single.end({ timeout: 2 });
    }
  });

  it("rejects a connection with leftover guest-cart session context", async () => {
    const url = new URL(fixture.url);
    url.username = role;
    url.password = rolePassword;
    const single = postgres(url.toString(), { max: 1, prepare: false });
    try {
      await single`SELECT set_config('app.guest_session_id', 'stale-guest-context', false)`;
      await expect(
        withUserRlsContext(drizzle(single, { schema }), a, async () => 1),
      ).rejects.toThrow("RLS runtime context unavailable");
    } finally {
      await single.end({ timeout: 2 });
    }
  });

  it("fails closed when an application table lacks required RLS", async () => {
    await fixture.client`ALTER TABLE carts NO FORCE ROW LEVEL SECURITY`;
    try {
      await expect(withUserRlsContext(scopedDb, a, async () => 1)).rejects.toThrow(
        "RLS runtime context unavailable",
      );
    } finally {
      await fixture.client`ALTER TABLE carts FORCE ROW LEVEL SECURITY`;
    }
  });
});
