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
] as const;

const unavailable = "RLS runtime context unavailable";
type ContextMode = "bridge" | "required";
const activeCallerTransactions = new WeakSet<object>();

async function runCallerOwnedContext<T>(
  transaction: DrizzleTx,
  userId: string,
  work: (tx: DrizzleTx) => Promise<T>,
  mode: ContextMode,
): Promise<T> {
  const key = transaction as object;
  if (activeCallerTransactions.has(key)) {
    throw new Error("Concurrent RLS scopes on the same caller-owned transaction are not supported");
  }
  activeCallerTransactions.add(key);
  try {
    return await transaction.transaction((tx) => runUserContext(tx, userId, work, mode));
  } finally {
    activeCallerTransactions.delete(key);
  }
}

function assertValidUserId(userId: string): void {
  if (!z.string().uuid().safeParse(userId).success) throw new Error("Invalid RLS identity");
}

/**
 * Set transaction-local context after validating role and schema state. This
 * does not authenticate userId or protect against arbitrary SQL; callers must
 * derive the ID from a verified session, retain application authorization,
 * and use only the supplied scoped transaction. It rejects leftover user or
 * guest-session GUCs; a future operation needing both identities must use an
 * explicit combined context, not nest this user-only helper.
 */
async function runUserContext<T>(
  tx: DrizzleTx,
  userId: string,
  work: (tx: DrizzleTx) => Promise<T>,
  mode: ContextMode,
): Promise<T> {
  const [state] = await tx.execute<{
    role_safe: boolean;
    existing_context: string | null;
    existing_guest_context: string | null;
    table_count: number;
    all_non_owner: boolean;
    all_rls_enabled: boolean;
    all_rls_forced: boolean;
    any_rls_enabled: boolean;
    any_rls_forced: boolean;
  }>(sql`
    WITH runtime_role_state AS (
      SELECT NOT (r.rolsuper OR r.rolbypassrls OR r.rolcreaterole)
        AND NOT EXISTS (
          SELECT 1 FROM pg_catalog.pg_roles candidate
          WHERE (candidate.rolsuper OR candidate.rolbypassrls OR candidate.rolcreaterole)
            AND pg_catalog.pg_has_role(current_user, candidate.oid, 'MEMBER')
        ) AS role_safe,
        NULLIF(current_setting('app.user_id', true), '') AS existing_context,
        NULLIF(current_setting('app.guest_session_id', true), '') AS existing_guest_context
      FROM pg_catalog.pg_roles r WHERE r.rolname = current_user
    ), target_tables AS (
      SELECT c.relname,
        c.relrowsecurity AS rls_enabled,
        c.relforcerowsecurity AS rls_forced,
        NOT pg_catalog.pg_has_role(current_user, c.relowner, 'MEMBER') AS not_owner
      FROM pg_catalog.pg_class c
      JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r', 'p')
        AND c.relname IN (${sql.join(
          protectedTables.map((name) => sql`${name}`),
          sql`, `,
        )})
    )
    SELECT r.role_safe,
      r.existing_context,
      r.existing_guest_context,
      COUNT(t.relname)::int AS table_count,
      COALESCE(bool_and(t.not_owner), false) AS all_non_owner,
      COALESCE(bool_and(t.rls_enabled), false) AS all_rls_enabled,
      COALESCE(bool_and(t.rls_forced), false) AS all_rls_forced,
      COALESCE(bool_or(t.rls_enabled), false) AS any_rls_enabled,
      COALESCE(bool_or(t.rls_forced), false) AS any_rls_forced
    FROM runtime_role_state r LEFT JOIN target_tables t ON true
    GROUP BY r.role_safe, r.existing_context, r.existing_guest_context
  `);

  const tableStateSafe =
    state?.role_safe &&
    !state.existing_context &&
    !state.existing_guest_context &&
    state.table_count === protectedTables.length &&
    state.all_non_owner &&
    (mode === "required"
      ? state.all_rls_enabled && state.all_rls_forced
      : !state.any_rls_enabled && !state.any_rls_forced);
  if (!tableStateSafe) throw new Error(unavailable);

  await tx.execute(sql`SELECT set_config('app.user_id', ${userId}, true)`);
  const result = await work(tx);
  await tx.execute(sql`SELECT set_config('app.user_id', '', true)`);
  return result;
}

/**
 * Strict context for enforcement mode. All seven tables must have ENABLE and
 * FORCE RLS, and this connection must not own them. It never falls back to
 * bridge behavior.
 */
export async function withUserRlsContext<T>(
  database: Database,
  userId: string,
  work: (tx: DrizzleTx) => Promise<T>,
): Promise<T> {
  assertValidUserId(userId);
  return database.transaction((tx) => runUserContext(tx, userId, work, "required"));
}

/**
 * Required-mode context nested inside a transaction already owned by the
 * caller. Uses a savepoint so a failed scoped operation can be rolled back
 * without poisoning the caller's outer transaction.
 */
export async function withUserRlsContextInTransaction<T>(
  transaction: DrizzleTx,
  userId: string,
  work: (tx: DrizzleTx) => Promise<T>,
): Promise<T> {
  assertValidUserId(userId);
  return runCallerOwnedContext(transaction, userId, work, "required");
}

/**
 * Temporary, explicit pre-enforcement bridge. It only runs while every target
 * table has RLS disabled and unforced, and rejects partial/enforced states. It
 * sets transaction-local context but provides no row isolation; application
 * predicates remain mandatory. Never use as an automatic fallback or in
 * required/enforced mode.
 */
export async function withUserRlsContextBridge<T>(
  database: Database,
  userId: string,
  work: (tx: DrizzleTx) => Promise<T>,
): Promise<T> {
  assertValidUserId(userId);
  return database.transaction((tx) => runUserContext(tx, userId, work, "bridge"));
}

/** Explicit bridge variant for a transaction already opened by the caller. */
export async function withUserRlsContextBridgeInTransaction<T>(
  transaction: DrizzleTx,
  userId: string,
  work: (tx: DrizzleTx) => Promise<T>,
): Promise<T> {
  assertValidUserId(userId);
  return runCallerOwnedContext(transaction, userId, work, "bridge");
}
