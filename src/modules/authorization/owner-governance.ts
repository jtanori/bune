import { and, eq, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, appSettings, users } from "@/infrastructure/db/schema";
import { can, type UserRole } from "@/modules/auth/permissions";
import {
  acquireAuthContainmentLock,
  revalidateActorInTransaction,
} from "@/modules/auth/session-security";

export const OWNER_GOVERNANCE_KEY = "owner_governance";

export type OwnerGovernanceErrorCode = "not_found" | "forbidden" | "last_owner" | "inactive";

export class OwnerGovernanceError extends Error {
  constructor(
    public readonly code: OwnerGovernanceErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "OwnerGovernanceError";
  }
}

export type Database = typeof db;
type Queryable = Pick<Database, "select">;

export interface AuditEventInput {
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
}

export interface RoleChangeInput {
  actorUserId: string | null;
  actorRole: UserRole | "system";
  /** Presented cookie token; when supplied, the current DB role is authoritative. */
  actorToken?: string | null;
  targetUserId: string;
  nextRole: UserRole;
  action?: string;
}

export interface RoleChangeResult {
  changed: boolean;
  previousRole: UserRole;
  user: typeof users.$inferSelect;
}

/**
 * Owner rows are managed only by an actor with `owners:manage`. Admins may
 * manage customers, collaborators, and other admins, but never an owner row.
 * System (CLI break-glass) bypasses the actor check; the last-owner invariant
 * still applies.
 */
export function canManageTargetRole(
  actorRole: UserRole | "system",
  targetRole: UserRole,
  nextRole: UserRole,
): boolean {
  if (actorRole === "system") return true;
  if (targetRole === "owner" || nextRole === "owner") {
    return can(actorRole, "owners:manage");
  }
  return can(actorRole, "users:manage");
}

export async function countActiveOwners(database: Queryable = db): Promise<number> {
  const [row] = await database
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(and(eq(users.role, "owner"), eq(users.isActive, true)));

  return row?.count ?? 0;
}

export async function hasActiveOwner(database: Queryable = db): Promise<boolean> {
  return (await countActiveOwners(database)) > 0;
}

export async function recordAuditEvent(
  input: AuditEventInput,
  database: Database = db,
): Promise<void> {
  await database.insert(adminAuditLog).values({
    actorUserId: input.actorUserId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    before: input.before ?? null,
    after: input.after ?? null,
  });
}

/**
 * Change one user's role with owner governance:
 * - lock the `owner_governance` settings row so concurrent changes serialize;
 * - re-check the active owner count before writing;
 * - refuse to demote the last active owner;
 * - write an append-only audit row.
 */
export async function changeUserRole(
  input: RoleChangeInput,
  database: Database = db,
): Promise<RoleChangeResult> {
  return database.transaction(async (tx) => {
    await tx.execute(
      sql`insert into app_settings (key, value) values (${OWNER_GOVERNANCE_KEY}, '{}'::jsonb) on conflict (key) do nothing`,
    );
    await tx.execute(
      sql`select 1 from app_settings where key = ${OWNER_GOVERNANCE_KEY} for update`,
    );

    // Lock order: owner governance first, auth containment second. Revocation
    // takes only the auth lock, so this ordering cannot form a cycle.
    await acquireAuthContainmentLock(tx);

    let authoritativeActorRole: UserRole | "system" = input.actorRole;
    if (input.actorToken != null) {
      const currentActor = await revalidateActorInTransaction(tx, input.actorToken);
      if (!input.actorUserId || currentActor.id !== input.actorUserId) {
        throw new OwnerGovernanceError("forbidden", "Forbidden: stale actor session");
      }
      authoritativeActorRole = currentActor.role;
    }

    const [target] = await tx.select().from(users).where(eq(users.id, input.targetUserId)).limit(1);

    if (!target) {
      throw new OwnerGovernanceError("not_found", "User not found");
    }
    if (!target.isActive) {
      throw new OwnerGovernanceError("inactive", "Cannot change an inactive user's role");
    }

    const previousRole = target.role as UserRole;
    if (!canManageTargetRole(authoritativeActorRole, previousRole, input.nextRole)) {
      throw new OwnerGovernanceError("forbidden", "Forbidden: you cannot modify this user's role");
    }

    if (previousRole === input.nextRole) {
      return { changed: false, previousRole, user: target };
    }

    if (previousRole === "owner" && input.nextRole !== "owner") {
      const owners = await countActiveOwners(tx);
      if (owners <= 1) {
        throw new OwnerGovernanceError(
          "last_owner",
          "Cannot demote, deactivate, or delete the last active owner",
        );
      }
    }

    const [updated] = await tx
      .update(users)
      .set({ role: input.nextRole, updatedAt: new Date() })
      .where(eq(users.id, target.id))
      .returning();

    await tx.insert(adminAuditLog).values({
      actorUserId: input.actorUserId,
      action: input.action ?? "user.role_changed",
      entityType: "user",
      entityId: target.id,
      before: { role: previousRole, isActive: target.isActive },
      after: { role: input.nextRole, isActive: target.isActive },
    });

    return { changed: true, previousRole, user: updated! };
  });
}
