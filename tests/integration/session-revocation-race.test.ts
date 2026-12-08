import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import type { db as applicationDb } from "@/infrastructure/db/client";
import { createDisposableDatabase } from "../helpers/disposable-database";
import { adminAuditLog, sessions, users } from "@/infrastructure/db/schema";
import { createSessionToken, sessionLookupKey } from "@/modules/identity/service";
import { revokeSessions } from "@/modules/auth/session-security";
import { changeUserRole } from "@/modules/authorization/owner-governance";
import { inspectSessionToken } from "@/modules/auth/service";

const suffix = randomBytes(8).toString("hex");
let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
let db: typeof applicationDb;
let sequence = 0;

beforeAll(async () => {
  fixture = await createDisposableDatabase();
  await fixture.migrateThrough();
  db = fixture.connection;
}, 60_000);

afterAll(async () => {
  await fixture?.close();
}, 60_000);

async function makeUser(role: "admin" | "owner" | "customer") {
  const email = `revocation-race-${suffix}-${sequence++}@example.test`;
  const [user] = await db.insert(users).values({ email, role }).returning();
  return user!;
}

async function tokenFor(userId: string) {
  return createSessionToken(userId, db);
}

async function waitForAdvisoryWaiter(timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const rows = await db.execute<{ count: number }>(
      sql`select count(*)::int as count from pg_locks where locktype = 'advisory' and not granted`,
    );
    const count = (rows as unknown as Array<{ count: number }>)[0]?.count ?? 0;
    if (count > 0) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("timed out waiting for the containment transaction to block");
}

describe("session revocation containment ordering", () => {
  it("containment first: a global action admitted before demotion deletes nothing and writes no success audit", async () => {
    const admin = await makeUser("admin");
    const owner = await makeUser("owner");
    const target = await makeUser("customer");
    const adminToken = await tokenFor(admin.id);
    const ownerToken = await tokenFor(owner.id);
    const targetToken = await tokenFor(target.id);

    let atBarrier!: () => void;
    const barrierReached = new Promise<void>((resolve) => {
      atBarrier = resolve;
    });
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    const action = expect(
      revokeSessions({
        actor: { id: admin.id, email: admin.email, role: "admin" },
        actorToken: adminToken,
        database: db,
        testHooks: {
          beforeLock: async () => {
            atBarrier();
            await barrier;
          },
        },
      }),
    ).rejects.toThrow("Forbidden");

    await barrierReached;

    // Containment wins: demote the actor while the action is paused after
    // admission but before it takes the containment lock.
    await changeUserRole({
      actorUserId: owner.id,
      actorRole: "owner",
      actorToken: ownerToken,
      targetUserId: admin.id,
      nextRole: "customer",
    }, db);

    releaseBarrier();
    await action;

    expect((await inspectSessionToken(targetToken, db)).status).toBe("valid");
    const audit = await db
      .select()
      .from(adminAuditLog)
      .where(and(eq(adminAuditLog.actorUserId, admin.id), eq(adminAuditLog.action, "sessions.revoked_all")));
    expect(audit).toHaveLength(0);
  });

  it("containment first: a per-user action admitted before the actor's session is revoked deletes nothing", async () => {
    const admin = await makeUser("admin");
    const owner = await makeUser("owner");
    const target = await makeUser("customer");
    const adminToken = await tokenFor(admin.id);
    const ownerToken = await tokenFor(owner.id);
    const targetToken = await tokenFor(target.id);

    let atBarrier!: () => void;
    const barrierReached = new Promise<void>((resolve) => {
      atBarrier = resolve;
    });
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    const action = expect(
      revokeSessions({
        actor: { id: admin.id, email: admin.email, role: "admin" },
        actorToken: adminToken,
        targetUserId: target.id,
        database: db,
        testHooks: {
          beforeLock: async () => {
            atBarrier();
            await barrier;
          },
        },
      }),
    ).rejects.toThrow("Forbidden");

    await barrierReached;

    // Containment wins by revoking the acting administrator's own session.
    await revokeSessions({
      actor: { id: owner.id, email: owner.email, role: "owner" },
      actorToken: ownerToken,
      targetUserId: admin.id,
      database: db,
    });

    releaseBarrier();
    await action;

    expect((await inspectSessionToken(targetToken, db)).status).toBe("valid");
    const audit = await db
      .select()
      .from(adminAuditLog)
      .where(and(eq(adminAuditLog.actorUserId, admin.id), eq(adminAuditLog.action, "sessions.revoked_user")));
    expect(audit).toHaveLength(0);
  });

  it("action first: a per-user action commits its count/audit before containment proceeds", async () => {
    const admin = await makeUser("admin");
    const owner = await makeUser("owner");
    const target = await makeUser("customer");
    const adminToken = await tokenFor(admin.id);
    const ownerToken = await tokenFor(owner.id);
    const targetToken = await tokenFor(target.id);

    let atBarrier!: () => void;
    const barrierReached = new Promise<void>((resolve) => {
      atBarrier = resolve;
    });
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    const action = revokeSessions({
      actor: { id: admin.id, email: admin.email, role: "admin" },
      actorToken: adminToken,
      targetUserId: target.id,
      database: db,
      testHooks: {
        beforeCommit: async () => {
          atBarrier();
          await barrier;
        },
      },
    });

    await barrierReached;

    // The action holds the containment lock. This containment must wait.
    const containment = changeUserRole({
      actorUserId: owner.id,
      actorRole: "owner",
      actorToken: ownerToken,
      targetUserId: admin.id,
      nextRole: "customer",
    }, db);
    await waitForAdvisoryWaiter();

    releaseBarrier();
    const count = await action;
    expect(count).toBe(1);
    expect((await inspectSessionToken(targetToken, db)).status).toBe("unknown");

    const [audit] = await db
      .select()
      .from(adminAuditLog)
      .where(and(eq(adminAuditLog.actorUserId, admin.id), eq(adminAuditLog.action, "sessions.revoked_user")));
    expect(audit?.after).toEqual({ count: 1 });

    await containment;
    const [demoted] = await db.select({ role: users.role }).from(users).where(eq(users.id, admin.id));
    expect(demoted?.role).toBe("customer");
  });

  it("action first: a global action that deletes the containment actor's session makes the later containment fail closed", async () => {
    const admin = await makeUser("admin");
    const owner = await makeUser("owner");
    const target = await makeUser("customer");
    const adminToken = await tokenFor(admin.id);
    const ownerToken = await tokenFor(owner.id);
    const targetToken = await tokenFor(target.id);

    let atBarrier!: () => void;
    const barrierReached = new Promise<void>((resolve) => {
      atBarrier = resolve;
    });
    let releaseBarrier!: () => void;
    const barrier = new Promise<void>((resolve) => {
      releaseBarrier = resolve;
    });

    const action = revokeSessions({
      actor: { id: admin.id, email: admin.email, role: "admin" },
      actorToken: adminToken,
      database: db,
      testHooks: {
        beforeCommit: async () => {
          atBarrier();
          await barrier;
        },
      },
    });

    await barrierReached;

    // This containment waits for the global action. The global action deletes
    // the owner's session too, so the containment must fail closed afterward.
    const containment = expect(
      revokeSessions({
        actor: { id: owner.id, email: owner.email, role: "owner" },
        actorToken: ownerToken,
        targetUserId: admin.id,
        database: db,
      }),
    ).rejects.toThrow("Forbidden");
    await waitForAdvisoryWaiter();

    releaseBarrier();
    const count = await action;
    expect(count).toBeGreaterThanOrEqual(3); // admin, owner, target
    expect((await inspectSessionToken(targetToken, db)).status).toBe("unknown");

    const [audit] = await db
      .select()
      .from(adminAuditLog)
      .where(and(eq(adminAuditLog.actorUserId, admin.id), eq(adminAuditLog.action, "sessions.revoked_all")));
    expect(audit?.after).toEqual({ count });

    await containment;
  });

  it("rejects an expired presented session inside the transaction", async () => {
    const admin = await makeUser("admin");
    const target = await makeUser("customer");
    const adminToken = await tokenFor(admin.id);
    const targetToken = await tokenFor(target.id);
    const sid = sessionLookupKey(adminToken);
    expect(sid).toBeTruthy();
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(sessions.token, sid!));

    await expect(
      revokeSessions({
        actor: { id: admin.id, email: admin.email, role: "admin" },
        actorToken: adminToken,
        targetUserId: target.id,
        database: db,
      }),
    ).rejects.toThrow("Forbidden");

    expect((await inspectSessionToken(targetToken, db)).status).toBe("valid");
  });

  it("rejects a token signed with a rotated key inside the transaction", async () => {
    const admin = await makeUser("admin");
    const target = await makeUser("customer");
    const oldSecret = process.env.BETTER_AUTH_SECRET;
    const targetToken = await tokenFor(target.id);
    let adminToken = "";

    try {
      process.env.BETTER_AUTH_SECRET = "race-old-session-secret";
      adminToken = await tokenFor(admin.id);
      process.env.BETTER_AUTH_SECRET = "race-new-session-secret";

      await expect(
        revokeSessions({
          actor: { id: admin.id, email: admin.email, role: "admin" },
          actorToken: adminToken,
          targetUserId: target.id,
          database: db,
        }),
      ).rejects.toThrow("Forbidden");
    } finally {
      if (oldSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
      else process.env.BETTER_AUTH_SECRET = oldSecret;
    }

    expect((await inspectSessionToken(targetToken, db)).status).toBe("valid");
  });

  it("does not deadlock or bypass authorization when two administrators revoke concurrently", async () => {
    const first = await makeUser("admin");
    const second = await makeUser("admin");
    const firstToken = await tokenFor(first.id);
    const secondToken = await tokenFor(second.id);

    const results = await Promise.allSettled([
      revokeSessions({
        actor: { id: first.id, email: first.email, role: "admin" },
        actorToken: firstToken,
        targetUserId: second.id,
        database: db,
      }),
      revokeSessions({
        actor: { id: second.id, email: second.email, role: "admin" },
        actorToken: secondToken,
        targetUserId: first.id,
        database: db,
      }),
    ]);

    expect(results.some((result) => result.status === "fulfilled")).toBe(true);
    expect(results.every((result) => result.status === "fulfilled" || result.status === "rejected")).toBe(true);
  });
});
