import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, users } from "@/infrastructure/db/schema";
import {
  changeUserRole,
  countActiveOwners,
  OwnerGovernanceError,
} from "@/modules/authorization/owner-governance";

const suffix = `${Date.now()}-owner-gov`;
const email = (name: string) => `${name}-${suffix}@example.com`;

interface TestUser {
  id: string;
  role: string;
}

describe("Integration: owner governance (OWN-AC-04/05/08)", () => {
  let admin: TestUser;
  let customer: TestUser;
  let ownerA: TestUser;
  let previousOwners: Array<{ id: string; role: string; isActive: boolean }> = [];
  const createdIds: string[] = [];

  async function createUser(role: "admin" | "customer", name: string): Promise<TestUser> {
    const [user] = await db
      .insert(users)
      .values({ email: email(name), passwordHash: "test-only", role })
      .returning({ id: users.id, role: users.role });
    createdIds.push(user!.id);
    return user!;
  }

  beforeAll(async () => {
    await db.execute(
      sql`insert into app_settings (key, value) values ('owner_governance', '{}'::jsonb) on conflict (key) do nothing`,
    );

    // The integration database is seeded with an owner. Park existing owners
    // so this suite can exercise the zero/one/many-owner transitions.
    previousOwners = await db
      .select({ id: users.id, role: users.role, isActive: users.isActive })
      .from(users)
      .where(eq(users.role, "owner"));
    if (previousOwners.length > 0) {
      await db.update(users).set({ role: "admin" }).where(eq(users.role, "owner"));
    }

    admin = await createUser("admin", "admin");
    customer = await createUser("customer", "customer");
    ownerA = await createUser("admin", "owner-a");

    await changeUserRole({
      actorUserId: null,
      actorRole: "system",
      targetUserId: ownerA.id,
      nextRole: "owner",
      action: "test.seed_owner",
    });
  });

  afterAll(async () => {
    if (createdIds.length > 0) {
      await db.delete(adminAuditLog).where(inArray(adminAuditLog.entityId, createdIds));
      await db.delete(users).where(inArray(users.id, createdIds));
    }
    for (const previous of previousOwners) {
      await db
        .update(users)
        .set({ role: previous.role, isActive: previous.isActive })
        .where(eq(users.id, previous.id));
    }
  });

  it("blocks an admin from promoting to owner", async () => {
    await expect(
      changeUserRole({
        actorUserId: admin.id,
        actorRole: "admin",
        targetUserId: customer.id,
        nextRole: "owner",
      }),
    ).rejects.toMatchObject({ code: "forbidden" satisfies OwnerGovernanceError["code"] });
  });

  it("blocks an admin from demoting or editing an owner row", async () => {
    await expect(
      changeUserRole({
        actorUserId: admin.id,
        actorRole: "admin",
        targetUserId: ownerA.id,
        nextRole: "admin",
      }),
    ).rejects.toMatchObject({ code: "forbidden" satisfies OwnerGovernanceError["code"] });
  });

  it("lets an owner promote another user and writes an audit row", async () => {
    const result = await changeUserRole({
      actorUserId: ownerA.id,
      actorRole: "owner",
      targetUserId: customer.id,
      nextRole: "owner",
    });
    expect(result.changed).toBe(true);

    const [audit] = await db
      .select()
      .from(adminAuditLog)
      .where(eq(adminAuditLog.entityId, customer.id))
      .limit(1);
    expect(audit?.action).toBe("user.role_changed");
    expect(audit?.actorUserId).toBe(ownerA.id);
    expect(audit?.before).toEqual({ role: "customer", isActive: true });
    expect(audit?.after).toEqual({ role: "owner", isActive: true });
  });

  it("refuses to demote the last active owner", async () => {
    // Demote the second owner so exactly one remains.
    await changeUserRole({
      actorUserId: ownerA.id,
      actorRole: "owner",
      targetUserId: customer.id,
      nextRole: "admin",
    });
    expect(await countActiveOwners()).toBe(1);

    await expect(
      changeUserRole({
        actorUserId: ownerA.id,
        actorRole: "owner",
        targetUserId: ownerA.id,
        nextRole: "admin",
      }),
    ).rejects.toMatchObject({ code: "last_owner" satisfies OwnerGovernanceError["code"] });
  });

  it("serializes concurrent demotions so at least one owner remains", async () => {
    await changeUserRole({
      actorUserId: ownerA.id,
      actorRole: "owner",
      targetUserId: customer.id,
      nextRole: "owner",
    });
    expect(await countActiveOwners()).toBe(2);

    const results = await Promise.allSettled([
      changeUserRole({
        actorUserId: ownerA.id,
        actorRole: "owner",
        targetUserId: ownerA.id,
        nextRole: "admin",
      }),
      changeUserRole({
        actorUserId: ownerA.id,
        actorRole: "owner",
        targetUserId: customer.id,
        nextRole: "admin",
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      code: "last_owner",
    });
    expect(await countActiveOwners()).toBe(1);
  });

  it("records denied attempts when the action logs them", async () => {
    // The action-layer audit is covered by the server-action tests; here we
    // verify the append-only table accepts a denied-attempt row.
    await db.insert(adminAuditLog).values({
      actorUserId: admin.id,
      action: "user.role_change_denied",
      entityType: "user",
      entityId: ownerA.id,
      before: null,
      after: { attemptedRole: "owner" },
    });

    const [row] = await db
      .select()
      .from(adminAuditLog)
      .where(eq(adminAuditLog.action, "user.role_change_denied"))
      .limit(1);
    expect(row?.entityId).toBe(ownerA.id);
  });
});
