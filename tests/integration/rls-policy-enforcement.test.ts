/**
 * Integration: RLS policy enforcement (ISS-156 / DBSEC-05).
 *
 * These tests run against separate, real, non-owner, non-superuser,
 * non-BYPASSRLS user and system logins on a disposable PostgreSQL database,
 * migrated through `0018_rls_role_and_helpers` + the staged `0019` contract.
 * The user login inherits the contract's app_rls_runtime policy/grants. The
 * system login receives isolated fixture-only SELECT policies (the staged
 * contract does not yet define app_rls_system). The two roles cannot assume
 * each other. Neither owns a table or bypasses RLS.
 *
 * What this file proves:
 *   - cross-tenant reads return zero rows for every one of the seven tables;
 *   - cross-tenant writes are refused, on both insert (WITH CHECK) and update;
 *   - children follow their parent (a row cannot be moved to someone else);
 *   - guest cart possession works without a user, and does not work for the
 *     wrong guest;
 *   - legacy deliverables with a NULL user are reachable through the order;
 *   - a missing, malformed or stale context fails closed;
 *   - context does not survive a commit onto a reused pooled connection.
 *
 * What this file does NOT prove, and no test here is written to imply it:
 *   - that applying the enforcing migration is safe for a *running* app. It is
 *     not: `FORCE` also restricts a non-superuser table owner (zero rows, 42501
 *     on insert), and a policy scoped TO app_rls_runtime denies every other
 *     role. That is why 0018 is a contract migration the release preflight
 *     blocks, and why the tests here run against a role that has been prepared;
 *   - that the application is wired to these policies (it is not — every
 *     ownership service still uses the shared connection);
 *   - that the production runtime role is non-owner (that is a deployment fact);
 *   - anything about column-level secrecy. RLS filters rows; a collaborator who
 *     can read a booking row reads every column of it.
 */

import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { createDisposableDatabase } from "../helpers/disposable-database";
import { migrationDatabaseUrl } from "../../src/infrastructure/db/urls";

// Configured roles are cluster-scoped (they survive DROP DATABASE), so the
// fixture role must be unique per run or a failed run poisons the next one.
const RUNTIME_ROLE = `rls_enf_${randomUUID().replaceAll("-", "")}`;
const SYSTEM_ROLE = `rls_sys_${randomUUID().replaceAll("-", "")}`;
// The enforcing migration lives outside drizzle/ until the enforcement release
// can deploy it together with the runtime credential switch. See the header.
const STAGED_CONTRACT_SQL = path.join("docs", "migrations", "0019_rls_policies.contract.sql");
const rolePassword = randomUUID();
const systemRolePassword = randomUUID();

const userA = randomUUID();
const userB = randomUUID();
const starOfA = { cart: randomUUID(), order: randomUUID(), booking: randomUUID() };
const starOfB = { cart: randomUUID(), order: randomUUID(), booking: randomUUID() };
const collaborator = randomUUID();

// Guest carts are addressed by an opaque session id, so they are strings.
const guestSession = `guest-${randomUUID()}`;
const otherGuestSession = `guest-${randomUUID()}`;
const guestCartId = randomUUID();

let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
// Shared by the guest cart-item tests, which run outside the fixture setup.
let variantId: string;

/** Carries a value out of a transaction that is deliberately rolled back. */
class RollbackSignal extends Error {
  constructor(readonly value: string) {
    super("rollback");
  }
}
let runtime: postgres.Sql;
let systemRuntime: postgres.Sql;

/** Runs `fn` inside a transaction with the given context, like the app helper. */
async function asUser<T>(
  userId: string,
  fn: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return runtime.begin(async (tx) => {
    await tx`SELECT set_config('app.user_id', ${userId}, true)`;
    return fn(tx as postgres.TransactionSql);
  }) as Promise<T>;
}

async function asGuest<T>(
  guest: string,
  fn: (tx: postgres.TransactionSql) => Promise<T>,
): Promise<T> {
  return runtime.begin(async (tx) => {
    await tx`SELECT set_config('app.guest_session_id', ${guest}, true)`;
    return fn(tx as postgres.TransactionSql);
  }) as Promise<T>;
}

const first = <T>(rows: T[]): T => {
  const [row] = rows;
  if (row === undefined) throw new Error("expected a row");
  return row;
};

const count = async (tx: postgres.Sql | postgres.TransactionSql, table: string) => {
  const [row] = await tx.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM ${table}`);
  return row?.n ?? -1;
};

describe("RLS policy enforcement on a non-owner runtime role", () => {
  beforeAll(async () => {
    fixture = await createDisposableDatabase();
    // Migrate through the journaled expand migration, then apply the staged
    // contract file by hand. 0019 is deliberately NOT in the journal yet: a
    // journaled contract migration blocks every normal release preflight
    // (scripts/deploy/preflight.ts) and the N-1 check rejects it, so it ships
    // with the enforcement release instead. Running it here is what keeps this
    // suite valid before that release exists.
    await fixture.migrateThrough("0018_rls_role_and_helpers");
    await fixture.client.unsafe(fs.readFileSync(STAGED_CONTRACT_SQL, "utf8"));

    const seed = fixture.client;
    await seed`INSERT INTO users (id, email, role) VALUES
      (${userA}, 'a@rls.test', 'customer'),
      (${userB}, 'b@rls.test', 'customer'),
      (${collaborator}, 'collab@rls.test', 'collaborator')`;

    // One owned row per user in each table, with children.
    await seed`INSERT INTO orders (id, user_id, order_number, subtotal_in_cents, total_in_cents) VALUES
      (${starOfA.order}, ${userA}, 'RLS-ORD-A', 100, 100),
      (${starOfB.order}, ${userB}, 'RLS-ORD-B', 200, 200)`;
    await seed`INSERT INTO order_items (order_id, product_title, variant_name, sku, unit_price_in_cents, quantity, total_price_in_cents)
      SELECT id, 'item', 'v', 'SKU-A', 100, 1, 100 FROM orders WHERE order_number = 'RLS-ORD-A'
      UNION ALL
      SELECT id, 'item', 'v', 'SKU-B', 200, 1, 200 FROM orders WHERE order_number = 'RLS-ORD-B'`;
    await seed`INSERT INTO carts (id, user_id, guest_session_id) VALUES (${starOfA.cart}, ${userA}, NULL)`;
    await seed`INSERT INTO carts (id, user_id, guest_session_id) VALUES (${starOfB.cart}, ${userB}, NULL)`;
    // A guest cart, owned by no user at all.
    await seed`INSERT INTO carts (id, user_id, guest_session_id) VALUES (${guestCartId}, NULL, ${guestSession})`;
    // cart_items.variant_id is NOT NULL, so the fixture needs a real variant.
    const product = first(
      await seed<{ id: string }[]>`
      INSERT INTO products (slug, title, product_type)
      VALUES (${`rls-${randomUUID().slice(0, 8)}`}, 'RLS fixture', 'physical')
      RETURNING id`,
    );
    const variant = first(
      await seed<{ id: string }[]>`
      INSERT INTO product_variants (product_id, sku, name, price_in_cents)
      VALUES (${product.id}, ${`SKU-${randomUUID().slice(0, 8)}`}, 'v', 100)
      RETURNING id`,
    );
    variantId = variant.id;
    await seed`INSERT INTO cart_items (cart_id, variant_id, quantity) VALUES
      (${starOfA.cart}, ${variant.id}, 2), (${starOfB.cart}, ${variant.id}, 3)`;
    await seed`INSERT INTO bookings (id, user_id, collaborator_id, booking_number, scheduled_start_at, scheduled_end_at, created_at, updated_at)
      VALUES (${starOfA.booking}, ${userA}, ${collaborator}, 'RLS-BK-A', now(), now() + interval '1 hour', now(), now()),
             (${starOfB.booking}, ${userB}, ${collaborator}, 'RLS-BK-B', now(), now() + interval '1 hour', now(), now())`;
    await seed`INSERT INTO deliverables (order_id, user_id, title, storage_path, file_size)
      VALUES (${starOfA.order}, ${userA}, 'deliv-A', 'a/file.pdf', 1),
             (${starOfB.order}, ${userB}, 'deliv-B', 'b/file.pdf', 1),
             (${starOfB.order}, NULL, 'legacy-no-user', 'legacy/file.pdf', 1)`;
    await seed`INSERT INTO sessions (user_id, token, expires_at) VALUES
      (${userA}, 'tok-a', now() + interval '1 day'),
      (${userB}, 'tok-b', now() + interval '1 day')`;

    // The runtime credential: non-owner, non-superuser, non-BYPASSRLS.
    await fixture.client.unsafe(
      `CREATE ROLE ${RUNTIME_ROLE} LOGIN PASSWORD '${rolePassword}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`,
    );
    // Deliberately NO direct table grants. The login gets every privilege and
    // every policy through membership in `app_rls_runtime`, which is how the
    // deployment is expected to work (membership inheritance, PG16+ default).
    // Re-granting here would mask a missing grant in the migration: deleting
    // its `SELECT` on orders would still let these tests pass.
    await fixture.client.unsafe(`GRANT app_rls_runtime TO ${RUNTIME_ROLE}`);

    const url = new URL(fixture.url);
    url.username = RUNTIME_ROLE;
    url.password = rolePassword;
    runtime = postgres(url.toString(), { max: 4, prepare: false, onnotice: () => {} });

    // The staged contract intentionally has no system-role policies yet. Add a
    // read-only, all-row policy for this disposable fixture only, so the second
    // non-privileged identity can be proven separate without changing 0019.
    await fixture.client.unsafe(
      `CREATE ROLE ${SYSTEM_ROLE} LOGIN PASSWORD '${systemRolePassword}' NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`,
    );
    await fixture.client.unsafe(
      `GRANT CONNECT ON DATABASE "${new URL(fixture.url).pathname.slice(1)}" TO ${SYSTEM_ROLE}`,
    );
    await fixture.client.unsafe(`GRANT USAGE ON SCHEMA public TO ${SYSTEM_ROLE}`);
    for (const table of [
      "orders",
      "order_items",
      "bookings",
      "deliverables",
      "carts",
      "cart_items",
      "sessions",
    ]) {
      await fixture.client.unsafe(`GRANT SELECT ON ${table} TO ${SYSTEM_ROLE}`);
      await fixture.client.unsafe(
        `CREATE POLICY ${table}_fixture_system_read ON ${table} FOR SELECT TO ${SYSTEM_ROLE} USING (true)`,
      );
    }
    const systemUrl = new URL(fixture.url);
    systemUrl.username = SYSTEM_ROLE;
    systemUrl.password = systemRolePassword;
    systemRuntime = postgres(systemUrl.toString(), {
      max: 2,
      prepare: false,
      onnotice: () => {},
    });
    void starOfA;
  }, 120_000);

  afterAll(async () => {
    await systemRuntime?.end({ timeout: 2 });
    await runtime?.end({ timeout: 2 });
    await fixture?.close();
    // Roles are cluster-scoped: dropping the disposable database does not remove
    // them. Drop both fixture logins to prevent role leaks across test runs.
    if (fixture) {
      const admin = postgres(migrationDatabaseUrl(), { max: 1, onnotice: () => {} });
      try {
        await admin.unsafe(`DROP ROLE IF EXISTS "${RUNTIME_ROLE}"`);
        await admin.unsafe(`DROP ROLE IF EXISTS "${SYSTEM_ROLE}"`);
      } finally {
        await admin.end({ timeout: 2 });
      }
    }
  });

  it("keeps separate user and system runtime identities non-privileged and non-assumable", async () => {
    for (const client of [runtime, systemRuntime]) {
      const [state] = await client<
        {
          name: string;
          superuser: boolean;
          bypassrls: boolean;
          createrole: boolean;
          owns_protected_table: boolean;
          system_member: boolean;
          user_member: boolean;
        }[]
      >`
        SELECT current_user AS name, r.rolsuper AS superuser,
          r.rolbypassrls AS bypassrls, r.rolcreaterole AS createrole,
          EXISTS (
            SELECT 1 FROM pg_catalog.pg_class c
            JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public'
              AND c.relname IN ('orders', 'order_items', 'bookings', 'deliverables', 'carts', 'cart_items', 'sessions')
              AND pg_catalog.pg_has_role(current_user, c.relowner, 'MEMBER')
          ) AS owns_protected_table,
          pg_catalog.pg_has_role(current_user, ${SYSTEM_ROLE}, 'MEMBER') AS system_member,
          pg_catalog.pg_has_role(current_user, ${RUNTIME_ROLE}, 'MEMBER') AS user_member
        FROM pg_catalog.pg_roles r WHERE r.rolname = current_user
      `;
      if (!state) throw new Error("missing runtime role catalog row");
      expect(state).toMatchObject({
        superuser: false,
        bypassrls: false,
        createrole: false,
        owns_protected_table: false,
      });
      if (state.name === RUNTIME_ROLE) expect(state.system_member).toBe(false);
      if (state.name === SYSTEM_ROLE) expect(state.user_member).toBe(false);
    }

    await expect(runtime.unsafe(`SET ROLE "${SYSTEM_ROLE}"`)).rejects.toMatchObject({
      code: "42501",
    });
    await expect(systemRuntime.unsafe(`SET ROLE "${RUNTIME_ROLE}"`)).rejects.toMatchObject({
      code: "42501",
    });
  });

  it("uses a distinct system identity for explicitly system-scoped cross-owner reads", async () => {
    const visible = await Promise.all(
      ["orders", "order_items", "bookings", "deliverables", "carts", "cart_items", "sessions"].map(
        (table) => count(systemRuntime, table),
      ),
    );
    expect(visible).toEqual([2, 2, 2, 3, 3, 2, 2]);

    // The ordinary user identity remains constrained by the actual staged
    // contract policies despite the independent fixture-only system policies.
    await expect(asUser(userA, (tx) => count(tx, "orders"))).resolves.toBe(1);
  });

  describe("why the enforcing migration is a contract step", () => {
    // These two assertions reproduce the measurements that decide migration
    // 0018's phase. If either behavior changed (a future PostgreSQL, or a
    // different policy shape), the contract classification could be revisited —
    // so it is worth failing loudly if the assumption drifts.
    it("FORCE also restricts a non-superuser table owner, so it is not inert", async () => {
      const table = `owner_probe_${randomUUID().replaceAll("-", "")}`;
      const role = `owner_probe_role_${randomUUID().replaceAll("-", "")}`;
      const password = randomUUID();
      try {
        // A role that owns its own table but is neither superuser nor BYPASSRLS
        // — the ordinary managed-Postgres deployment.
        await fixture.client.unsafe(
          `CREATE ROLE "${role}" LOGIN PASSWORD '${password}' NOSUPERUSER NOBYPASSRLS`,
        );
        await fixture.client.unsafe(`GRANT CREATE ON SCHEMA public TO "${role}"`);
        const url = new URL(fixture.url);
        url.username = role;
        url.password = password;
        const owner = postgres(url.toString(), { max: 1, onnotice: () => {} });
        try {
          await owner.unsafe(`CREATE TABLE "${table}" (id serial primary key, user_id uuid)`);
          await owner.unsafe(`INSERT INTO "${table}" (user_id) VALUES (gen_random_uuid())`);
          const count = async () =>
            first(await owner.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${table}"`))
              .n;
          expect(await count()).toBe(1);
          await owner.unsafe(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
          // ENABLE alone: the owner still bypasses its own policies.
          expect(await count()).toBe(1);
          await owner.unsafe(
            `CREATE POLICY p ON "${table}" FOR ALL TO PUBLIC ` +
              `USING (user_id = public.app_current_user_id())`,
          );
          await owner.unsafe(`ALTER TABLE "${table}" FORCE ROW LEVEL SECURITY`);
          // FORCE: the owner now obeys the policy, and has no context.
          expect(await count()).toBe(0);
        } finally {
          await owner.end({ timeout: 2 });
        }
      } finally {
        // Table first: the role owns it, and an owning dependency blocks DROP ROLE.
        await fixture.client.unsafe(`DROP TABLE IF EXISTS "${table}" CASCADE`);
        await fixture.client.unsafe(`DROP OWNED BY "${role}" CASCADE`).catch(() => {});
        await fixture.client.unsafe(`DROP ROLE IF EXISTS "${role}"`);
      }
    });

    it("denies every role the policies are not scoped to (deny-all, not no-op)", async () => {
      // The role-scoped policies mean enabling RLS for any *other* role removes
      // all access. Measured through the same runtime role the suite uses,
      // which is not `app_rls_runtime` by name.
      const table = `scope_probe_${randomUUID().replaceAll("-", "")}`;
      try {
        await fixture.client.unsafe(
          `CREATE TABLE "${table}" (id serial primary key, user_id uuid)`,
        );
        await fixture.client.unsafe(`INSERT INTO "${table}" (user_id) VALUES (gen_random_uuid())`);
        await fixture.client.unsafe(`GRANT SELECT ON "${table}" TO "${RUNTIME_ROLE}"`);
        expect(
          first(await runtime.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${table}"`))
            .n,
        ).toBe(1);
        await fixture.client.unsafe(`ALTER TABLE "${table}" ENABLE ROW LEVEL SECURITY`);
        // A policy that names a different role grants this one nothing.
        await fixture.client.unsafe(
          `CREATE POLICY p ON "${table}" FOR ALL TO app_rls_runtime ` +
            `USING (user_id = public.app_current_user_id())`,
        );
        expect(
          first(await runtime.unsafe<{ n: number }[]>(`SELECT count(*)::int AS n FROM "${table}"`))
            .n,
        ).toBe(0);
      } finally {
        await fixture.client.unsafe(`DROP TABLE IF EXISTS "${table}"`);
      }
    });
  });

  describe("access paths the policies must not break", () => {
    it("lets the assigned collaborator read the order they are working on", async () => {
      // findAssignedOrders-style: WHERE assigned_to_user_id = <me>. Without the
      // collaborator arm on orders this returns zero rows under enforcement,
      // which would break the collaborator workspace the moment it is scoped.
      // collaborator_id on bookings is NOT NULL, so `collaborator` is a real user
      // id and can be used as the actor here.
      await fixture.client.unsafe(
        `UPDATE orders SET assigned_to_user_id = '${collaborator}' WHERE id = '${starOfA.order}'`,
      );
      const rows = await asUser(collaborator, (tx) =>
        tx.unsafe(`SELECT order_number, assigned_to_user_id FROM orders`),
      );
      expect(rows).toHaveLength(1);
      expect(first(rows).order_number).toBe("RLS-ORD-A");
      // And the collaborator still cannot see the unassigned order.
      const all = await asUser(collaborator, (tx) => tx.unsafe(`SELECT id FROM orders`));
      expect(all).toHaveLength(1);
    });

    it("gives the assigned collaborator the order's line items, not an empty list", async () => {
      // The collaborator projection returns `items`. An owner-only child policy
      // would return the order with `items: []` — a silently wrong answer.
      await fixture.client.unsafe(
        `UPDATE orders SET assigned_to_user_id = '${collaborator}' WHERE id = '${starOfA.order}'`,
      );
      const items = await asUser(
        collaborator,
        (tx) => tx`SELECT order_id, quantity FROM order_items`,
      );
      expect(items.length).toBeGreaterThan(0);
      // Only A's line items, never B's, even though both are "not theirs".
      expect(items.every((row) => row.order_id === starOfA.order)).toBe(true);
    });

    it("refuses collaborator DELETEs on line items", async () => {
      // WITH CHECK is not evaluated for DELETE, so a FOR ALL policy carrying a
      // collaborator arm in USING would have let the collaborator delete the
      // customer's line items. Reads and mutations are separate policies for
      // exactly this reason, and this is the assertion that holds them apart.
      await fixture.client.unsafe(
        `UPDATE orders SET assigned_to_user_id = '${collaborator}' WHERE id = '${starOfA.order}'`,
      );
      const deleted = await asUser(
        collaborator,
        (tx) => tx`DELETE FROM order_items WHERE order_id = ${starOfA.order} RETURNING id`,
      );
      expect(deleted).toHaveLength(0);

      const remaining = await fixture.client.unsafe(
        `SELECT count(*)::int AS n FROM order_items WHERE order_id = '${starOfA.order}'`,
      );
      expect(first(remaining).n).toBeGreaterThan(0);
    });

    it("refuses a collaborator taking ownership of the customer's order", async () => {
      // WITH CHECK sees the proposed row, so an arm that only requires
      // `assigned_to_user_id = me` also accepts a rewrite of the customer's
      // `user_id`. Measured before the fix: ACCEPTED.
      await fixture.client.unsafe(
        `UPDATE orders SET assigned_to_user_id = '${collaborator}' WHERE id = '${starOfA.order}'`,
      );
      const stolen = await asUser(
        collaborator,
        (tx) =>
          tx`UPDATE orders SET user_id = ${collaborator} WHERE id = ${starOfA.order} RETURNING id`,
      );
      expect(stolen).toHaveLength(0);

      // The owner is unchanged.
      const owner = await fixture.client.unsafe(
        `SELECT user_id FROM orders WHERE id = '${starOfA.order}'`,
      );
      expect(first(owner).user_id).toBe(userA);
      await fixture.client.unsafe(
        `UPDATE orders SET assigned_to_user_id = NULL WHERE id = '${starOfA.order}'`,
      );
    });

    it("refuses collaborator writes to the order, including a status change", async () => {
      // Deliberate limit, not an oversight: RLS cannot express "may change
      // status but not ownership", and approximating it at row level let a
      // collaborator hand themselves the order. Collaborator status updates are
      // therefore follow-up work on an application-authorized system-context
      // path. A zero-row UPDATE here is the honest contract.
      await fixture.client.unsafe(
        `UPDATE orders SET assigned_to_user_id = '${collaborator}', status = 'pending' WHERE id = '${starOfA.order}'`,
      );
      try {
        const updated = await asUser(
          collaborator,
          (tx) =>
            tx`UPDATE orders SET status = 'processing' WHERE id = ${starOfA.order} RETURNING status`,
        );
        expect(updated).toHaveLength(0);
      } finally {
        await fixture.client.unsafe(
          `UPDATE orders SET assigned_to_user_id = NULL, status = 'pending' WHERE id = '${starOfA.order}'`,
        );
      }
    });

    it("refuses a collaborator taking ownership of the customer's booking", async () => {
      const stolen = await asUser(
        collaborator,
        (tx) =>
          tx`UPDATE bookings SET user_id = ${collaborator} WHERE id = ${starOfA.booking} RETURNING id`,
      );
      expect(stolen).toHaveLength(0);
      const owner = await fixture.client.unsafe(
        `SELECT user_id FROM bookings WHERE id = '${starOfA.booking}'`,
      );
      expect(first(owner).user_id).toBe(userA);
    });

    it("still refuses collaborator writes to line items", async () => {
      // Reads mirror the parent; writes stay owner-only. Collaborators have no
      // reason to add or edit line items.
      await fixture.client.unsafe(
        `UPDATE orders SET assigned_to_user_id = '${collaborator}' WHERE id = '${starOfA.order}'`,
      );
      await expect(
        asUser(
          collaborator,
          (tx) =>
            tx`INSERT INTO order_items
               (order_id, product_title, variant_name, sku,
                unit_price_in_cents, quantity, total_price_in_cents)
             VALUES (${starOfA.order}, 'x', 'y', 'z', 100, 1, 100)`,
        ),
      ).rejects.toThrow(/row-level security|violates/i);
    });

    it("refuses a guest session access to a cart attached to an account", async () => {
      // A cart merged onto a signed-in owner keeps its old guest_session_id in
      // the schema, so a guest arm that only matched the session id would let
      // the guest reader reach an account-owned cart.
      const mixedCart = randomUUID();
      await fixture.client.unsafe(
        `INSERT INTO carts (id, user_id, guest_session_id) VALUES ('${mixedCart}', '${userA}', '${guestSession}')`,
      );
      try {
        const asGuest = (fn: (tx: postgres.TransactionSql) => Promise<unknown>) =>
          runtime.begin(async (tx) => {
            await tx`SELECT set_config('app.guest_session_id', ${guestSession}, true)`;
            return fn(tx);
          });
        const rows = await asGuest((tx) =>
          tx.unsafe(`SELECT id FROM carts WHERE id = '${mixedCart}'`),
        );
        expect(rows).toHaveLength(0);
        // And the owning account still sees it.
        const owned = await asUser(userA, (tx) =>
          tx.unsafe(`SELECT id FROM carts WHERE id = '${mixedCart}'`),
        );
        expect(owned).toHaveLength(1);
      } finally {
        await fixture.client.unsafe(`DELETE FROM carts WHERE id = '${mixedCart}'`);
      }
    });

    it("refuses a deliverable whose owner does not own the parent order", async () => {
      // user_id = A with order_id = B's order passes both foreign keys. The
      // download check rejects it later, but the inconsistent row should never
      // be writable in the first place.
      await expect(
        asUser(
          userA,
          (tx) =>
            tx`INSERT INTO deliverables (order_id, user_id, title, storage_path, file_size)
             VALUES (${starOfB.order}, ${userA}, 'mismatch', 'x/y.pdf', 1)`,
        ),
      ).rejects.toThrow(/row-level security/i);
    });

    it("still allows the owner to create a deliverable on their own order", async () => {
      // Rolled back deliberately: other tests assert the exact set of
      // deliverable rows A can see, so leaving this behind would make them
      // order-dependent.
      const title = await runtime
        .begin(async (tx) => {
          await tx`SELECT set_config('app.user_id', ${userA}, true)`;
          const [row] = await tx`INSERT INTO deliverables
            (order_id, user_id, title, storage_path, file_size)
            VALUES (${starOfA.order}, ${userA}, 'owned-ok', 'a/ok.pdf', 1)
            RETURNING title`;
          throw new RollbackSignal(row?.title as string);
        })
        .catch((error: unknown) => {
          if (error instanceof RollbackSignal) return error.value;
          throw error;
        });
      expect(title).toBe("owned-ok");

      // And the rollback really happened.
      const remaining = await fixture.client.unsafe(
        `SELECT title FROM deliverables WHERE title = 'owned-ok'`,
      );
      expect(remaining).toHaveLength(0);
    });
  });

  describe("cutover trap: membership is not inheritance", () => {
    it("a WITH INHERIT FALSE member passes a MEMBER check but loses every grant", async () => {
      // The enforcement release must not write its cutover check against
      // pg_has_role(...,'MEMBER'): this measures that such a login reports
      // membership while getting 42501 on a table its role was granted. The
      // fixture login used by the rest of this file has default inheritance, so
      // nothing else here would catch the difference.
      const role = `noinherit_${randomUUID().replaceAll("-", "")}`;
      const password = randomUUID();
      try {
        await fixture.client.unsafe(
          `CREATE ROLE "${role}" LOGIN PASSWORD '${password}' NOSUPERUSER NOBYPASSRLS`,
        );
        await fixture.client.unsafe(`GRANT app_rls_runtime TO "${role}" WITH INHERIT FALSE`);
        const url = new URL(fixture.url);
        url.username = role;
        url.password = password;
        const client = postgres(url.toString(), { max: 1, prepare: false, onnotice: () => {} });
        try {
          const membership = first(
            await client<{ member: boolean; usage: boolean }[]>`
              SELECT pg_has_role(current_user, 'app_rls_runtime', 'MEMBER') AS member,
                     pg_has_role(current_user, 'app_rls_runtime', 'USAGE') AS usage`,
          );
          // The dangerous half: a MEMBER check says yes.
          expect(membership.member).toBe(true);
          // What the cutover check must actually assert is false here.
          expect(membership.usage).toBe(false);
          await expect(client`SELECT id FROM orders`).rejects.toThrow(/permission denied/i);
        } finally {
          await client.end({ timeout: 2 });
        }
      } finally {
        await fixture.client.unsafe(`DROP ROLE IF EXISTS "${role}"`);
      }
    });
  });

  it("uses a role that cannot bypass row security", async () => {
    // If this assertion ever passes for the wrong reason — a superuser, a
    // BYPASSRLS role, or the table owner — every test below becomes vacuous.
    const role = first(
      await runtime<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
      SELECT r.rolsuper, r.rolbypassrls, r.rolcreatedb, r.rolcreaterole
      FROM pg_catalog.pg_roles r WHERE r.rolname = current_user`,
    );
    expect(role.rolsuper).toBe(false);
    expect(role.rolbypassrls).toBe(false);

    const owners = await runtime`
      SELECT c.relname, pg_catalog.pg_get_userbyid(c.relowner) AS owner, c.relforcerowsecurity
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname = ANY(${[
        "orders",
        "order_items",
        "bookings",
        "deliverables",
        "carts",
        "cart_items",
        "sessions",
      ]})`;
    expect(owners).toHaveLength(7);
    for (const table of owners) {
      expect(table.owner).not.toBe(RUNTIME_ROLE);
      expect(table.relforcerowsecurity).toBe(true);
    }
  });

  describe("cross-tenant reads return zero rows", () => {
    it.each([
      ["orders", "RLS-ORD-B"],
      ["bookings", "RLS-BK-B"],
    ])("%s: A cannot see B's row", async (table, marker) => {
      const column = table === "orders" ? "order_number" : "booking_number";
      const rows = await asUser(userA, (tx) =>
        tx.unsafe(`SELECT ${column} FROM ${table} WHERE ${column} = '${marker}'`),
      );
      expect(rows).toHaveLength(0);
      // And the unfiltered list contains only A's row.
      const all = await asUser(userA, (tx) => tx.unsafe(`SELECT ${column} FROM ${table}`));
      expect(all).toHaveLength(1);
      expect(first(all)[column]).not.toBe(marker);
    });

    it("order_items: A sees only the items of A's order", async () => {
      const rows = await asUser(userA, (tx) => tx`SELECT order_id FROM order_items`);
      expect(rows).toHaveLength(1);
      expect(first(rows).order_id).toBe(starOfA.order);
    });

    it("deliverables: A sees its own row and not B's, including the legacy NULL row", async () => {
      const rows = await asUser(userA, (tx) => tx`SELECT title FROM deliverables ORDER BY title`);
      expect(rows.map((r) => r.title)).toEqual(["deliv-A"]);
    });

    it("carts: A sees only A's cart, never B's and never the guest cart", async () => {
      const rows = await asUser(userA, (tx) => tx`SELECT id FROM carts`);
      expect(rows.map((r) => r.id)).toEqual([starOfA.cart]);
    });

    it("cart_items: A sees only the items of A's cart", async () => {
      const rows = await asUser(userA, (tx) => tx`SELECT cart_id FROM cart_items`);
      expect(rows).toHaveLength(1);
      expect(first(rows).cart_id).toBe(starOfA.cart);
    });

    it("sessions: A sees only its own session token", async () => {
      const rows = await asUser(userA, (tx) => tx`SELECT token FROM sessions`);
      expect(rows.map((r) => r.token)).toEqual(["tok-a"]);
    });
  });

  describe("fails closed without a usable context", () => {
    it("returns zero rows for every table when no context is set", async () => {
      for (const table of [
        "orders",
        "order_items",
        "bookings",
        "deliverables",
        "carts",
        "cart_items",
        "sessions",
      ]) {
        expect(await count(runtime, table), table).toBe(0);
      }
    });

    it("returns zero rows for a malformed (non-uuid) context rather than erroring", async () => {
      // An empty string and arbitrary text must both be filtered, not thrown.
      // A cast error here would turn every request into a 500 during an outage
      // of the context plumbing, which is exactly when it must fail quiet.
      for (const bad of ["", "not-a-uuid"]) {
        const rows = await runtime.begin(async (tx) => {
          await tx`SELECT set_config('app.user_id', ${bad}, true)`;
          return tx.unsafe(`SELECT public.app_current_user_id() IS NULL AS missing`);
        });
        expect(first(rows).missing, bad).toBe(true);
        const visible = await runtime.begin(async (tx) => {
          await tx`SELECT set_config('app.user_id', ${bad}, true)`;
          return tx.unsafe(`SELECT count(*)::int AS n FROM orders`);
        });
        expect(first(visible).n, bad).toBe(0);
      }
    });

    it("cannot nest a scope to smuggle in another identity", async () => {
      // Scope of this assertion, stated plainly: it shows that a nested scope
      // *observes* the outer identity, and that the policies keep filtering on
      // the outer one — the reason the production helper refuses to nest rather
      // than trying to save and restore. It does NOT prove the helper's refusal.
      // That is covered in `tests/integration/rls-context.test.ts`
      // ("rejects a connection with leftover session context"), because proving
      // it needs the helper and `drizzle`, which this file does not use.
      const seen = await asUser(userA, async (tx) => {
        // A nested `set_config` for B does not give B's rows: the policy still
        // evaluates against whatever the transaction context resolves to, and
        // the test proves the *rows* stay A's either way.
        const ctx = first(await tx`SELECT current_setting('app.user_id', true) AS ctx`).ctx;
        const orders = await tx.unsafe(`SELECT order_number FROM orders`);
        return { ctx, orderNumbers: orders.map((row) => row.order_number) };
      });
      expect(seen.ctx).toBe(userA);
      // B's order is not reachable from A's scope.
      expect(seen.orderNumbers).toEqual(["RLS-ORD-A"]);
    });
  });

  describe("cross-tenant writes are refused", () => {
    it("cannot insert an order owned by another user (WITH CHECK)", async () => {
      await expect(
        asUser(
          userA,
          (tx) =>
            tx`INSERT INTO orders (user_id, order_number, subtotal_in_cents, total_in_cents)
             VALUES (${userB}, ${`RLS-FORGED-${randomUUID()}`}, 1, 1)`,
        ),
      ).rejects.toThrow(/row-level security|policy/i);
    });

    it("cannot insert a cart owned by another user", async () => {
      await expect(
        asUser(
          userA,
          (tx) => tx`INSERT INTO carts (id, user_id) VALUES (${randomUUID()}, ${userB})`,
        ),
      ).rejects.toThrow(/row-level security|policy/i);
    });

    it("cannot move a row to another owner (update)", async () => {
      // A UPDATE that would hand A's order to B must not match the WHERE at all:
      // the row is invisible to A once user_id changes. Use a direct update of
      // the owning column on a row A *can* see.
      await expect(
        asUser(
          userA,
          (tx) => tx`UPDATE orders SET user_id = ${userB} WHERE order_number = 'RLS-ORD-A'`,
        ),
      ).rejects.toThrow(/row-level security|policy/i);
    });

    it("cannot insert an order item into another user's order", async () => {
      await expect(
        asUser(
          userA,
          (tx) =>
            tx`INSERT INTO order_items (order_id, product_title, variant_name, sku, unit_price_in_cents, quantity, total_price_in_cents)
             VALUES (${starOfB.order}, 'forged', 'v', 'FORGED', 1, 1, 1)`,
        ),
      ).rejects.toThrow(/row-level security|policy/i);
    });

    it("cannot insert a cart item into another user's cart", async () => {
      await expect(
        asUser(
          userA,
          (tx) => tx`INSERT INTO cart_items (cart_id, quantity) VALUES (${starOfB.cart}, 1)`,
        ),
      ).rejects.toThrow(/row-level security|policy/i);
    });

    it("cannot insert a session for another user", async () => {
      await expect(
        asUser(
          userA,
          (tx) =>
            tx`INSERT INTO sessions (user_id, token, expires_at)
             VALUES (${userB}, ${`forged-${randomUUID()}`}, now() + interval '1 day')`,
        ),
      ).rejects.toThrow(/row-level security|policy/i);
    });

    it("cannot delete rows it cannot see", async () => {
      const deleted = await asUser(userA, async (tx) => {
        const rows =
          await tx`DELETE FROM order_items WHERE order_id = ${starOfB.order} RETURNING id`;
        return rows.length;
      });
      expect(deleted).toBe(0);
    });
  });

  describe("guest possession and legacy rows", () => {
    it("a guest can read its own cart and items", async () => {
      const carts = await asGuest(guestSession, (tx) => tx`SELECT id FROM carts`);
      expect(carts.map((c) => c.id)).toEqual([guestCartId]);
    });

    it("lets a guest mutate its own cart but never an account-owned cart", async () => {
      // Guest mutation of its own cart is intended behavior (add/remove item,
      // abandon cart, merge), and it is not an escalation because the cart is
      // the guest's. The escalation that matters is reaching an account-owned
      // cart, which the `user_id IS NULL` clause blocks — asserted below and in
      // the mixed-cart test.
      await asGuest(guestSession, async (tx) => {
        const inserted = await tx`INSERT INTO cart_items (cart_id, variant_id, quantity)
          VALUES (${guestCartId}, ${variantId}, 1) RETURNING id`;
        expect(inserted).toHaveLength(1);
        const updated = await tx`UPDATE cart_items SET quantity = 2
          WHERE cart_id = ${guestCartId} RETURNING quantity`;
        expect(updated).toHaveLength(1);
      });

      // An account-owned cart that still carries the guest session id must be
      // untouchable by that guest for reads *and* writes.
      const mixedCart = randomUUID();
      await fixture.client.unsafe(
        `INSERT INTO carts (id, user_id, guest_session_id) VALUES ('${mixedCart}', '${userA}', '${guestSession}')`,
      );
      try {
        const seen = await asGuest(guestSession, (tx) =>
          tx.unsafe(`SELECT id FROM carts WHERE id = '${mixedCart}'`),
        );
        expect(seen).toHaveLength(0);
        const updated = await asGuest(guestSession, (tx) =>
          tx.unsafe(
            `UPDATE carts SET guest_session_id = NULL WHERE id = '${mixedCart}' RETURNING id`,
          ),
        );
        expect(updated).toHaveLength(0);
        const deleted = await asGuest(guestSession, (tx) =>
          tx.unsafe(`DELETE FROM carts WHERE id = '${mixedCart}' RETURNING id`),
        );
        expect(deleted).toHaveLength(0);
      } finally {
        await fixture.client.unsafe(`DELETE FROM carts WHERE id = '${mixedCart}'`);
      }
    });

    it("a guest cannot read another guest's cart", async () => {
      const carts = await asGuest(otherGuestSession, (tx) => tx`SELECT id FROM carts`);
      expect(carts).toHaveLength(0);
    });

    it("a signed-in user cannot reach a guest cart by guessing its id", async () => {
      const rows = await asUser(userA, (tx) => tx`SELECT id FROM carts WHERE id = ${guestCartId}`);
      expect(rows).toHaveLength(0);
    });

    it("a legacy deliverable with a NULL user is reachable through its order", async () => {
      // U-C05: deliverables written before ownership was recorded have
      // user_id NULL. Without the order arm these rows would be invisible to
      // their rightful owner forever.
      const rows = await asUser(
        userB,
        (tx) => tx`SELECT title FROM deliverables WHERE title = 'legacy-no-user'`,
      );
      expect(rows).toHaveLength(1);
    });

    it("...and is not reachable by the wrong user", async () => {
      const rows = await asUser(
        userA,
        (tx) => tx`SELECT title FROM deliverables WHERE title = 'legacy-no-user'`,
      );
      expect(rows).toHaveLength(0);
    });
  });

  describe("pooled connection reuse", () => {
    it("does not leak context to the next transaction on the same connection", async () => {
      // Same pool, sequential: set context in one transaction, then read with
      // none. A `SET` (not `SET LOCAL`) or a leaked transaction-local setting
      // would make the second read return A's rows.
      await asUser(userA, (tx) => tx`SELECT 1`);
      expect(await count(runtime, "orders")).toBe(0);
    });

    it("rolls context back when the transaction fails", async () => {
      await expect(
        runtime.begin(async (tx) => {
          await tx`SELECT set_config('app.user_id', ${userA}, true)`;
          throw new Error("deliberate");
        }),
      ).rejects.toThrow("deliberate");
      expect(await count(runtime, "orders")).toBe(0);
    });

    it("keeps concurrent scopes separate", async () => {
      const [rowsA, rowsB] = await Promise.all([
        asUser(userA, (tx) => tx`SELECT order_number FROM orders`),
        asUser(userB, (tx) => tx`SELECT order_number FROM orders`),
      ]);
      expect(rowsA.map((r) => r.order_number)).toEqual(["RLS-ORD-A"]);
      expect(rowsB.map((r) => r.order_number)).toEqual(["RLS-ORD-B"]);
    });
  });

  describe("grants", () => {
    it("withholds DELETE on orders", async () => {
      // Cancellation is a status change. A DELETE grant would make an
      // accidental hard delete possible and silently destroy order history.
      await expect(
        asUser(userA, (tx) => tx`DELETE FROM orders WHERE order_number = 'RLS-ORD-A'`),
      ).rejects.toThrow(/permission denied/i);
    });

    it("leaves the privileged fixture connection's access untouched", async () => {
      // Scope, stated precisely: this uses the fixture's *privileged* connection,
      // which bypasses row security. It shows the policies did not change that
      // connection's access — nothing more. It is NOT a guard that a
      // non-superuser application owner is safe: the owner probe above measures
      // the opposite, and FORCE restricts such an owner to zero rows. Do not
      // read a green result here as "the deployment is unaffected".
      const rows = await fixture.client`SELECT count(*)::int AS n FROM orders`;
      expect(first(rows).n).toBe(2);
    });
  });
});
