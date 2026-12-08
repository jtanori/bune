import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, sessions, users } from "@/infrastructure/db/schema";
import { createSessionToken, sessionLookupKey } from "@/modules/identity/service";
import { inspectSessionToken } from "@/modules/auth/service";
import { revokeSessions } from "@/modules/auth/session-security";
import { resolveApiUser } from "@/app/api/v1/_lib/auth";

const suffix = randomBytes(8).toString("hex");
let admin: { id: string; email: string; role: "admin" };
let customer: { id: string; email: string; role: "customer" };
let other: { id: string; email: string; role: "customer" };

beforeAll(async () => {
  const [a, b, c] = await db.insert(users).values([
    { email: `session-admin-${suffix}@example.test`, role: "admin" },
    { email: `session-user-${suffix}@example.test`, role: "customer" },
    { email: `session-other-${suffix}@example.test`, role: "customer" },
  ]).returning({ id: users.id, email: users.email });
  admin = { ...a!, role: "admin" }; customer = { ...b!, role: "customer" }; other = { ...c!, role: "customer" };
});

afterAll(async () => {
  await db.delete(adminAuditLog).where(inArray(adminAuditLog.actorUserId, [admin.id, customer.id, other.id]));
  await db.delete(users).where(inArray(users.id, [admin.id, customer.id, other.id]));
});

describe("session revocation and rejection signals", () => {
  it("denies unauthorized per-user and global revocations without deleting or auditing", async () => {
    const token = await createSessionToken(customer.id);
    await expect(revokeSessions(customer, customer.id)).rejects.toThrow("Forbidden");
    await expect(revokeSessions(null)).rejects.toThrow("Forbidden");
    expect((await inspectSessionToken(token)).status).toBe("valid");
    expect(await db.select().from(adminAuditLog).where(eq(adminAuditLog.actorUserId, customer.id))).toHaveLength(0);
  });

  it("revokes only the target and records actor and actual count, including zero", async () => {
    const one = await createSessionToken(customer.id);
    const two = await createSessionToken(customer.id);
    const untouched = await createSessionToken(other.id);
    // Includes the session from the previous test.
    expect(await revokeSessions(admin, customer.id)).toBe(3);
    expect((await inspectSessionToken(one)).status).toBe("unknown");
    expect((await inspectSessionToken(two)).status).toBe("unknown");
    expect((await inspectSessionToken(untouched)).status).toBe("valid");
    expect(await revokeSessions(admin, customer.id)).toBe(0);
    const events = await db.select().from(adminAuditLog).where(and(eq(adminAuditLog.actorUserId, admin.id), eq(adminAuditLog.action, "sessions.revoked_user")));
    expect(events.map(e => e.after?.count).sort()).toEqual([0, 3]);
    expect(events.every(e => e.entityId === customer.id)).toBe(true);
  });

  it("globally revokes including the acting administrator and audits count", async () => {
    const token = await createSessionToken(admin.id);
    const countBefore = (await db.select({ id: sessions.id }).from(sessions)).length;
    const count = await revokeSessions(admin);
    expect(count).toBe(countBefore);
    expect((await inspectSessionToken(token)).status).toBe("unknown");
    const [event] = await db.select().from(adminAuditLog).where(and(eq(adminAuditLog.actorUserId, admin.id), eq(adminAuditLog.action, "sessions.revoked_all")));
    expect(event?.after).toEqual({ count });
    expect(event?.entityId).toBeNull();
  });

  it("rolls back deletions if the audit insert fails", async () => {
    const token = await createSessionToken(other.id);
    const nonexistentActor = { ...admin, id: "00000000-0000-4000-8000-000000000001" };
    await expect(revokeSessions(nonexistentActor, other.id)).rejects.toThrow();
    expect((await inspectSessionToken(token)).status).toBe("valid");
  });

  it("separates absent cookies from rejected credentials and throttles concurrent checks", async () => {
    // Isolated test database; clear only this signal to start a fresh window.
    await db.delete(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"));
    expect((await inspectSessionToken(undefined)).status).toBe("missing");
    expect(await resolveApiUser(new NextRequest("http://localhost/api/v1/test"))).toBeNull();
    expect(await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"))).toHaveLength(0);
    const invalid = `invalid-${suffix}`;
    const results = await Promise.all(Array.from({ length: 12 }, () => inspectSessionToken(invalid)));
    expect(results.every(r => r.status === "revoked_or_rotated")).toBe(true);
    expect((await inspectSessionToken(randomBytes(32).toString("hex"))).status).toBe("unknown");
    const rows = await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.after).toEqual({ reason: "revoked_or_rotated" });
    expect(JSON.stringify(rows)).not.toContain(invalid);
    await db.update(adminAuditLog).set({ createdAt: new Date(Date.now() - 61 * 60 * 1000) }).where(eq(adminAuditLog.id, rows[0]!.id));
    expect((await inspectSessionToken(randomBytes(32).toString("hex"))).status).toBe("unknown");
    const later = await db.select().from(adminAuditLog).where(eq(adminAuditLog.action, "security.session_rejected"));
    expect(later).toHaveLength(2);
    expect(later.some(row => row.after?.reason === "unknown")).toBe(true);
  });

  it("treats a token signed with a rotated secret as unverifiable", async () => {
    const old = process.env.BETTER_AUTH_SECRET;
    try {
      process.env.BETTER_AUTH_SECRET = "old-test-session-secret";
      const token = await createSessionToken(other.id);
      const sid = sessionLookupKey(token);
      process.env.BETTER_AUTH_SECRET = "new-test-session-secret";
      expect((await inspectSessionToken(token)).status).toBe("revoked_or_rotated");
      expect(sid).toBeTruthy();
      expect(await db.select().from(sessions).where(eq(sessions.token, sid!))).toHaveLength(1);
    } finally {
      if (old === undefined) delete process.env.BETTER_AUTH_SECRET; else process.env.BETTER_AUTH_SECRET = old;
    }
  });
});
