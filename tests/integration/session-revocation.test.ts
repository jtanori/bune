import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { NextRequest } from "next/server";
import type { db as applicationDb } from "@/infrastructure/db/client";
import { createDisposableDatabase } from "../helpers/disposable-database";
import { adminAuditLog, sessions, users } from "@/infrastructure/db/schema";
import { createSessionToken, sessionLookupKey } from "@/modules/identity/service";
import { inspectSessionToken } from "@/modules/auth/service";
import { recordSessionRejection, revokeSessions } from "@/modules/auth/session-security";
import { resolveApiUser } from "@/app/api/v1/_lib/auth";

const suffix = randomBytes(8).toString("hex");
let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
let db: typeof applicationDb;
let admin: { id: string; email: string; role: "admin" };
let customer: { id: string; email: string; role: "customer" };
let other: { id: string; email: string; role: "customer" };

beforeAll(async () => {
  fixture = await createDisposableDatabase();
  await fixture.migrateThrough();
  db = fixture.connection;
  const [a, b, c] = await db.insert(users).values([
    { email: `session-admin-${suffix}@example.test`, role: "admin" },
    { email: `session-user-${suffix}@example.test`, role: "customer" },
    { email: `session-other-${suffix}@example.test`, role: "customer" },
  ]).returning({ id: users.id, email: users.email });
  admin = { ...a!, role: "admin" }; customer = { ...b!, role: "customer" }; other = { ...c!, role: "customer" };
});

afterAll(async () => {
  await fixture?.close();
});

describe("session revocation and rejection signals", () => {
  async function failAuditFor(action: "sessions.revoked_user" | "sessions.revoked_all") {
    await db.execute(
      sql.raw(`create or replace function test_fail_session_audit() returns trigger language plpgsql as $$
        begin
          raise exception 'audit failure';
        end;
      $$`),
    );
    await db.execute(sql.raw(`drop trigger if exists test_fail_session_audit on admin_audit_log`));
    await db.execute(
      sql.raw(`create trigger test_fail_session_audit before insert on admin_audit_log
        for each row when (new.action = '${action}')
        execute function test_fail_session_audit()`),
    );
  }

  async function clearFailAudit() {
    await db.execute(sql.raw(`drop trigger if exists test_fail_session_audit on admin_audit_log`));
    await db.execute(sql.raw(`drop function if exists test_fail_session_audit()`));
  }

  it("denies unauthorized per-user and global revocations without deleting or auditing", async () => {
    const token = await createSessionToken(customer.id, db);
    const customerToken = await createSessionToken(customer.id, db);
    await expect(
      revokeSessions({
        actor: customer,
        actorToken: customerToken,
        targetUserId: customer.id,
        database: db,
      }),
    ).rejects.toThrow("Forbidden");
    await expect(
      revokeSessions({ actor: null, actorToken: null, database: db }),
    ).rejects.toThrow("Forbidden");
    expect((await inspectSessionToken(token, db)).status).toBe("valid");
    expect(await db.select().from(adminAuditLog).where(eq(adminAuditLog.actorUserId, customer.id))).toHaveLength(0);
    await db.delete(sessions).where(eq(sessions.token, sessionLookupKey(token)!));
    await db.delete(sessions).where(eq(sessions.token, sessionLookupKey(customerToken)!));
  });

  it("revokes only the target and records actor and actual count, including zero", async () => {
    const one = await createSessionToken(customer.id, db);
    const two = await createSessionToken(customer.id, db);
    const untouched = await createSessionToken(other.id, db);
    const adminToken = await createSessionToken(admin.id, db);
    expect(
      await revokeSessions({
        actor: admin,
        actorToken: adminToken,
        targetUserId: customer.id,
        database: db,
      }),
    ).toBe(2);
    expect((await inspectSessionToken(one, db)).status).toBe("unknown");
    expect((await inspectSessionToken(two, db)).status).toBe("unknown");
    expect((await inspectSessionToken(untouched, db)).status).toBe("valid");
    expect(
      await revokeSessions({
        actor: admin,
        actorToken: adminToken,
        targetUserId: customer.id,
        database: db,
      }),
    ).toBe(0);
    const events = await db.select().from(adminAuditLog).where(and(eq(adminAuditLog.actorUserId, admin.id), eq(adminAuditLog.action, "sessions.revoked_user")));
    expect(events.map(e => e.after?.count).sort()).toEqual([0, 2]);
    expect(events.every(e => e.entityId === customer.id)).toBe(true);
  });

  it("globally revokes including the acting administrator and audits count", async () => {
    const token = await createSessionToken(admin.id, db);
    const countBefore = (await db.select({ id: sessions.id }).from(sessions)).length;
    const count = await revokeSessions({ actor: admin, actorToken: token, database: db });
    expect(count).toBe(countBefore);
    expect((await inspectSessionToken(token, db)).status).toBe("unknown");
    const [event] = await db.select().from(adminAuditLog).where(and(eq(adminAuditLog.actorUserId, admin.id), eq(adminAuditLog.action, "sessions.revoked_all")));
    expect(event?.after).toEqual({ count });
    expect(event?.entityId).toBeNull();
  });

  it("does not invalidate a session issued after global revocation", async () => {
    // Models a login that passed credential checks before the delete but issues
    // its session afterward; revocation does not coordinate with issuance.
    const adminToken = await createSessionToken(admin.id, db);
    await revokeSessions({ actor: admin, actorToken: adminToken, database: db });
    const issuedAfterward = await createSessionToken(customer.id, db);
    expect((await inspectSessionToken(issuedAfterward, db)).status).toBe("valid");
  });

  it("rolls back deletions if the audit insert fails", async () => {
    const token = await createSessionToken(other.id, db);
    const adminToken = await createSessionToken(admin.id, db);
    await failAuditFor("sessions.revoked_user");
    try {
      await expect(
        revokeSessions({
          actor: admin,
          actorToken: adminToken,
          targetUserId: other.id,
          database: db,
        }),
      ).rejects.toThrow();
    } finally {
      await clearFailAudit();
    }
    expect((await inspectSessionToken(token, db)).status).toBe("valid");
  });

  it("rolls back global revocation if its audit insert fails", async () => {
    const first = await createSessionToken(customer.id, db);
    const second = await createSessionToken(other.id, db);
    const adminToken = await createSessionToken(admin.id, db);
    await failAuditFor("sessions.revoked_all");
    try {
      await expect(
        revokeSessions({ actor: admin, actorToken: adminToken, database: db }),
      ).rejects.toThrow();
    } finally {
      await clearFailAudit();
    }
    expect((await inspectSessionToken(first, db)).status).toBe("valid");
    expect((await inspectSessionToken(second, db)).status).toBe("valid");
  });

  it("separates absent cookies from rejected credentials and throttles concurrent checks", async () => {
    // Isolated test database; clear only this signal to start a fresh window.
    await db.delete(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"));
    expect((await inspectSessionToken(undefined, db)).status).toBe("missing");
    expect(await resolveApiUser(new NextRequest("http://localhost/api/v1/test"))).toBeNull();
    expect(await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"))).toHaveLength(0);
    const invalid = `invalid-${suffix}`;
    const unknown = randomBytes(32).toString("hex");
    const results = await Promise.all([
      ...Array.from({ length: 12 }, () => inspectSessionToken(invalid, db)),
      ...Array.from({ length: 12 }, () => inspectSessionToken(unknown, db)),
    ]);
    expect(results.filter(r => r.status === "revoked_or_rotated")).toHaveLength(12);
    expect(results.filter(r => r.status === "unknown")).toHaveLength(12);
    const rows = await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"));
    expect(rows).toHaveLength(2);
    expect(rows.map(row => row.after?.reason).sort()).toEqual(["revoked_or_rotated", "unknown"]);
    expect(JSON.stringify(rows)).not.toContain(invalid);
    await db.update(adminAuditLog).set({ createdAt: new Date(Date.now() - 61 * 60 * 1000) }).where(eq(adminAuditLog.id, rows.find(row => row.after?.reason === "unknown")!.id));
    await inspectSessionToken(unknown, db);
    await inspectSessionToken(invalid, db);
    const later = await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"));
    expect(later).toHaveLength(3);
    expect(later.filter(row => row.after?.reason === "unknown")).toHaveLength(2);
    expect(later.filter(row => row.after?.reason === "revoked_or_rotated")).toHaveLength(1);
  });

  it("does not wait for a busy reason lock or suppress the other reason", async () => {
    await db.delete(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"));
    let release!: () => void;
    let locked!: () => void;
    const lockedPromise = new Promise<void>(resolve => { locked = resolve; });
    const releasePromise = new Promise<void>(resolve => { release = resolve; });
    const holder = db.transaction(async tx => {
      await tx.execute(sql`select pg_advisory_xact_lock(1936028517, 1)`);
      locked();
      await releasePromise;
    });
    await lockedPromise;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        Promise.all([recordSessionRejection("revoked_or_rotated", db), recordSessionRejection("unknown", db)]),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("rejection check blocked on lock")), 2000); }),
      ]);
      const rows = await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"));
      expect(rows.map(row => row.after?.reason)).toEqual(["unknown"]);
    } finally {
      if (timer) clearTimeout(timer);
      release();
      await holder;
    }
    await recordSessionRejection("revoked_or_rotated", db);
    const rows = await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"));
    expect(rows.map(row => row.after?.reason).sort()).toEqual(["revoked_or_rotated", "unknown"]);
  });

  it("treats a token signed with a rotated secret as unverifiable", async () => {
    const old = process.env.BETTER_AUTH_SECRET;
    try {
      process.env.BETTER_AUTH_SECRET = "old-test-session-secret";
      const token = await createSessionToken(other.id, db);
      const sid = sessionLookupKey(token);
      process.env.BETTER_AUTH_SECRET = "new-test-session-secret";
      expect((await inspectSessionToken(token, db)).status).toBe("revoked_or_rotated");
      expect(sid).toBeTruthy();
      expect(await db.select().from(sessions).where(eq(sessions.token, sid!))).toHaveLength(1);
    } finally {
      if (old === undefined) delete process.env.BETTER_AUTH_SECRET; else process.env.BETTER_AUTH_SECRET = old;
    }
  });
});
