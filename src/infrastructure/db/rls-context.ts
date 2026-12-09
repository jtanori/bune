import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, DrizzleTx } from "./client";

const protectedTables = [
  "orders",
  "order_items",
  "bookings",
  "deliverables",
  "carts",
  "cart_items",
  "sessions",
];

/**
 * Preliminary fail-closed transaction boundary for future customer-scoped work.
 * This does not authenticate userId: the caller must derive it from a verified
 * session and keep application authorization. All queries must use `tx`, not
 * the global db. It is intentionally unused until compatible policies and
 * least-privilege deployment credentials have been independently validated.
 * Caller-settable context does not resist arbitrary SQL or stolen credentials.
 */
export async function withUserRlsContext<T>(
  database: Database,
  userId: string,
  work: (tx: DrizzleTx) => Promise<T>,
): Promise<T> {
  if (!z.string().uuid().safeParse(userId).success) throw new Error("Invalid RLS identity");
  return database.transaction(async (tx) => {
    const [role] = await tx.execute<{
      safe: boolean;
      existing_context: string | null;
    }>(sql`
      SELECT NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole)
        AND NOT EXISTS (
          SELECT 1 FROM pg_catalog.pg_roles candidate
          WHERE (candidate.rolsuper OR candidate.rolbypassrls OR candidate.rolcreaterole)
            AND pg_catalog.pg_has_role(current_user, candidate.oid, 'MEMBER')
        ) AS safe,
        current_setting('app.user_id', true) AS existing_context
      FROM pg_catalog.pg_roles r WHERE r.rolname = current_user
    `);
    if (!role?.safe || role.existing_context) throw new Error("RLS runtime context unavailable");
    const tables = await tx.execute<{ name: string; safe: boolean }>(sql`
      SELECT c.relname AS name,
        c.relrowsecurity AND c.relforcerowsecurity AND
        NOT pg_catalog.pg_has_role(current_user, c.relowner, 'MEMBER') AS safe
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
        AND c.relname IN (${sql.join(
          protectedTables.map((name) => sql`${name}`),
          sql`, `,
        )})
    `);
    if (tables.length !== protectedTables.length || tables.some((table) => !table.safe)) {
      throw new Error("RLS runtime context unavailable");
    }
    await tx.execute(sql`SELECT set_config('app.user_id', ${userId}, true)`);
    return work(tx);
  });
}
