import { and, eq, gt, sql } from "drizzle-orm";
import { db, type DrizzleTx } from "@/infrastructure/db/client";
import { adminAuditLog, sessions, users } from "@/infrastructure/db/schema";
import { can } from "@/modules/auth/permissions";
import { sessionLookupKey } from "@/modules/identity/service";
import type { CurrentUser } from "./service";
import { createRejectionLimiter, type RejectionReason } from "./rejection-limiter";
import { createLogger } from "@/infrastructure/logging/logger";

const logger = createLogger("auth.session-security");

const limitRejection = createRejectionLimiter();

/**
 * Single transaction-scoped lock for auth containment operations. Revocation,
 * role change, and user deactivation all take it, so an already-admitted action
 * either commits before containment or is revalidated after it. The key is in
 * the bigint advisory-lock keyspace; it is deliberately not shared with the
 * two-int rejection-throttle buckets below.
 */
export const AUTH_CONTAINMENT_LOCK_KEY = 1936028518;

/**
 * Test-only barriers. They are not reachable from a server action or client
 * input; they exist so the concurrency tests can pause the two orderings
 * deterministically instead of relying on sleeps.
 */
export interface RevokeSessionsTestHooks {
  beforeLock?: () => Promise<void>;
  beforeCommit?: () => Promise<void>;
}

export interface RevokeSessionsInput {
  actor: CurrentUser | null;
  /** The presented cookie token. Revalidated inside the containment lock. */
  actorToken?: string | null;
  targetUserId?: string;
  database?: typeof db;
  /** Test-only; see RevokeSessionsTestHooks. */
  testHooks?: RevokeSessionsTestHooks;
}

/** Acquire the auth-containment lock and bound how long a caller waits for it. */
export async function acquireAuthContainmentLock(tx: DrizzleTx): Promise<void> {
  await tx.execute(sql`set local lock_timeout = '5s'`);
  await tx.execute(sql`select pg_advisory_xact_lock(${AUTH_CONTAINMENT_LOCK_KEY}::bigint)`);
}

/**
 * Resolve the presented session inside the current transaction and lock its
 * user row. This is the authoritative check: the captured actor role is only a
 * fast-fail hint. A deleted session, expired session, inactive user, or rotated
 * signing key fails here.
 */
export async function revalidateActorInTransaction(
  tx: DrizzleTx,
  actorToken: string | null | undefined,
): Promise<CurrentUser> {
  if (!actorToken) throw new Error("Forbidden");
  const sid = sessionLookupKey(actorToken);
  if (!sid) throw new Error("Forbidden");

  const [row] = await tx
    .select({ id: users.id, email: users.email, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(eq(sessions.token, sid), gt(sessions.expiresAt, new Date()), eq(users.isActive, true)),
    )
    .limit(1)
    .for("update", { of: users });

  if (!row) throw new Error("Forbidden");
  return { id: row.id, email: row.email, role: row.role as CurrentUser["role"] };
}

// Two fixed database-wide buckets bound write amplification for arbitrary
// credentials. Try-locks avoid queueing a burst behind the writer. If that
// writer rolls back, concurrent attempts skipped during its transaction are
// not recorded; a subsequent rejection can try again.
export async function recordSessionRejection(
  reason: RejectionReason,
  database: typeof db = db,
): Promise<void> {
  const write = async (): Promise<boolean> => {
    try {
      return await database.transaction(async (tx) => {
        const bucket = reason === "revoked_or_rotated" ? 1 : 2;
        const [lock] = await tx.execute<{ acquired: boolean }>(
          sql`select pg_try_advisory_xact_lock(1936028517, ${bucket}) as acquired`,
        );
        if (!lock?.acquired) return false;
        const [recent] = await tx
          .select({ id: adminAuditLog.id })
          .from(adminAuditLog)
          .where(
            and(
              eq(adminAuditLog.action, "security.session_rejected"),
              sql`${adminAuditLog.after}->>'reason' = ${reason}`,
              gt(adminAuditLog.createdAt, sql`now() - interval '1 hour'`),
            ),
          )
          .limit(1);
        if (!recent) {
          await tx.insert(adminAuditLog).values({
            actorUserId: null,
            action: "security.session_rejected",
            entityType: "session",
            entityId: null,
            after: { reason },
          });
        }
        return true;
      });
    } catch {
      // Authentication remains fail-closed, but a logging outage must not turn a
      // rejected credential into a 500. Never include the credential in logs.
      logger.error("Unable to record session rejection");
      return false;
    }
  };
  // Injected databases are used by isolated integration fixtures. Production
  // calls use the shared local limiter in addition to the database-wide cap.
  if (database === db) await limitRejection(reason, write);
  else await write();
}

/**
 * Atomically delete sessions and record the actual affected count.
 *
 * The containment guarantee: inside the auth-containment lock we revalidate the
 * presented session and current user row, then delete and audit in the same
 * transaction. If containment (global/per-user revocation, role change,
 * deactivation, expiry) commits first, this action throws and writes no success
 * audit. If this action commits first, its deletion and audit are the
 * linearization point.
 */
export async function revokeSessions(input: RevokeSessionsInput): Promise<number> {
  const { actor, actorToken, targetUserId, database = db, testHooks } = input;

  // Fast failure before opening a transaction; the in-transaction check below
  // is authoritative.
  if (!actor || !can(actor.role, "users:manage")) throw new Error("Forbidden");
  const assertedActor = actor;
  if (
    targetUserId !== undefined &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUserId)
  ) {
    throw new Error("Invalid user ID");
  }

  return database.transaction(async (tx) => {
    await testHooks?.beforeLock?.();
    await acquireAuthContainmentLock(tx);

    const currentActor = await revalidateActorInTransaction(tx, actorToken);
    if (currentActor.id !== assertedActor.id || !can(currentActor.role, "users:manage")) {
      throw new Error("Forbidden");
    }

    if (targetUserId !== undefined) {
      const [target] = await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, targetUserId))
        .limit(1);
      if (!target) throw new Error("User not found");
    }

    const deleted =
      targetUserId === undefined
        ? await tx.delete(sessions).returning({ id: sessions.id })
        : await tx
            .delete(sessions)
            .where(eq(sessions.userId, targetUserId))
            .returning({ id: sessions.id });

    await tx.insert(adminAuditLog).values({
      actorUserId: currentActor.id,
      action: targetUserId === undefined ? "sessions.revoked_all" : "sessions.revoked_user",
      entityType: targetUserId === undefined ? "sessions" : "user",
      entityId: targetUserId ?? null,
      after: { count: deleted.length },
    });

    await testHooks?.beforeCommit?.();
    return deleted.length;
  });
}
