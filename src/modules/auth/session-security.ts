import { and, eq, gt, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, sessions, users } from "@/infrastructure/db/schema";
import { assertCan } from "@/modules/auth/permissions";
import type { CurrentUser } from "./service";
import { createRejectionLimiter, type RejectionReason } from "./rejection-limiter";

const limitRejection = createRejectionLimiter();

// Two fixed database-wide buckets bound write amplification for arbitrary
// credentials. Try-locks avoid queueing a burst behind the writer. If that
// writer rolls back, concurrent attempts skipped during its transaction are
// not recorded; a subsequent rejection can try again.
export async function recordSessionRejection(reason: RejectionReason, database: typeof db = db): Promise<void> {
  const write = async (): Promise<boolean> => {
    try {
      return await database.transaction(async (tx) => {
        const bucket = reason === "revoked_or_rotated" ? 1 : 2;
        const [lock] = await tx.execute<{ acquired: boolean }>(
          sql`select pg_try_advisory_xact_lock(1936028517, ${bucket}) as acquired`,
        );
        if (!lock?.acquired) return false;
        const [recent] = await tx.select({ id: adminAuditLog.id }).from(adminAuditLog).where(and(
          eq(adminAuditLog.action, "security.session_rejected"),
          sql`${adminAuditLog.after}->>'reason' = ${reason}`,
          gt(adminAuditLog.createdAt, sql`now() - interval '1 hour'`),
        )).limit(1);
        if (!recent) {
          await tx.insert(adminAuditLog).values({
            actorUserId: null, action: "security.session_rejected", entityType: "session",
            entityId: null, after: { reason },
          });
        }
        return true;
      });
    } catch (error) {
      // Authentication remains fail-closed, but a logging outage must not turn a
      // rejected credential into a 500. Never include the credential in logs.
      console.error("Unable to record session rejection", error instanceof Error ? error.name : "error");
      return false;
    }
  };
  // Injected databases are used by isolated integration fixtures. Production
  // calls use the shared local limiter in addition to the database-wide cap.
  if (database === db) await limitRejection(reason, write);
  else await write();
}

/** Atomically delete sessions and record the actual affected count. */
export async function revokeSessions(actor: CurrentUser | null, targetUserId?: string, database: typeof db = db): Promise<number> {
  assertCan(actor, "users:manage");
  if (!actor) throw new Error("Forbidden");
  if (targetUserId !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetUserId)) {
    throw new Error("Invalid user ID");
  }
  return database.transaction(async (tx) => {
    if (targetUserId !== undefined) {
      const [target] = await tx.select({ id: users.id }).from(users).where(eq(users.id, targetUserId)).limit(1);
      if (!target) throw new Error("User not found");
    }
    const deleted = targetUserId === undefined
      ? await tx.delete(sessions).returning({ id: sessions.id })
      : await tx.delete(sessions).where(eq(sessions.userId, targetUserId)).returning({ id: sessions.id });
    await tx.insert(adminAuditLog).values({
      actorUserId: actor.id,
      action: targetUserId === undefined ? "sessions.revoked_all" : "sessions.revoked_user",
      entityType: targetUserId === undefined ? "sessions" : "user",
      entityId: targetUserId ?? null,
      after: { count: deleted.length },
    });
    return deleted.length;
  });
}
