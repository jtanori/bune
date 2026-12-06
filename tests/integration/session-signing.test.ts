import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { eq, like } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { sessions, users } from "@/infrastructure/db/schema";
import {
  createSessionToken,
  invalidateSession,
  validateSessionToken,
} from "@/modules/identity/service";
import { getUserForSessionToken } from "@/modules/auth/service";
import { signSessionToken, verifySessionToken } from "@/modules/auth/session-token";
import { hashPassword } from "@/modules/identity/password";

/**
 * ISS-212 / G-S05 integration proof, against real PostgreSQL.
 *
 * The unit tests prove the MAC arithmetic. These prove the property the
 * deployment docs actually claim: the token the browser holds is a *signed*
 * token, the row stores the bare sid, and rotating `BETTER_AUTH_SECRET`
 * invalidates every session without touching the table.
 */
describe("Integration: signed sessions (ISS-212 / G-S05)", () => {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `session-${stamp}@session.test`;
  let userId = "";

  beforeAll(async () => {
    const [row] = await db
      .insert(users)
      .values({
        email,
        passwordHash: await hashPassword("SessionProof123!"),
        role: "customer",
        isActive: true,
      })
      .returning({ id: users.id });
    userId = row!.id;
  });

  afterAll(async () => {
    await db.delete(sessions).where(eq(sessions.userId, userId));
    await db.delete(users).where(eq(users.id, userId));
  });

  it("stores the sid but hands the browser a signed token", async () => {
    const token = await createSessionToken(userId);

    // The browser-facing token is signed...
    expect(token).toMatch(/^v1\.[0-9a-f]{64}\.[A-Za-z0-9_-]{43}$/);
    const verified = verifySessionToken(token);
    expect(verified.ok).toBe(true);

    // ...while the row holds only the bare sid, so a database leak alone does
    // not yield a usable cookie. (It yields the lookup key, not the signature.)
    const rows = await db
      .select({ token: sessions.token })
      .from(sessions)
      .where(eq(sessions.userId, userId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.token).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]!.token).not.toBe(token);
  });

  it("resolves the user from a valid signed token through both auth paths", async () => {
    const token = await createSessionToken(userId);

    const viaIdentity = await validateSessionToken(token);
    expect(viaIdentity?.email).toBe(email);

    const viaAuth = await getUserForSessionToken(token);
    expect(viaAuth?.email).toBe(email);
    expect(viaAuth?.role).toBe("customer");
  });

  it("refuses a forged session even when its sid names a real row", async () => {
    const token = await createSessionToken(userId);
    const [sid] = token.split(".").slice(1, 2);

    // Someone who knows a real sid but not the key cannot mint a token.
    const forged = signSessionToken(sid!, {
      BETTER_AUTH_SECRET: "attacker-guess",
      NODE_ENV: "test",
    });

    expect(await validateSessionToken(forged)).toBeNull();
    expect(await getUserForSessionToken(forged)).toBeNull();
  });

  it("refuses a bare-hex token once legacy acceptance is switched off", async () => {
    const token = await createSessionToken(userId);
    const sid = token.split(".")[1]!;

    // Default: the legacy format still works, because deploying this change
    // must not log every existing user out on the first request.
    expect(await validateSessionToken(sid)).not.toBeNull();

    const previous = process.env.SESSION_TOKEN_LEGACY_ACCEPT;
    process.env.SESSION_TOKEN_LEGACY_ACCEPT = "false";
    try {
      expect(await validateSessionToken(sid)).toBeNull();
      expect(await getUserForSessionToken(sid)).toBeNull();
      // Signed tokens keep working; only the legacy shape is refused.
      expect(await validateSessionToken(token)).not.toBeNull();
    } finally {
      if (previous === undefined) delete process.env.SESSION_TOKEN_LEGACY_ACCEPT;
      else process.env.SESSION_TOKEN_LEGACY_ACCEPT = previous;
    }
  });

  it("deletes the right row on logout whether given the signed token or the sid", async () => {
    const token = await createSessionToken(userId);
    await invalidateSession(token);
    expect(await validateSessionToken(token)).toBeNull();

    const second = await createSessionToken(userId);
    const sid = second.split(".")[1]!;
    await invalidateSession(sid);
    expect(await validateSessionToken(second)).toBeNull();
  });

  it("leaves orphan rows alone when an unsigned value is presented", async () => {
    const token = await createSessionToken(userId);
    await invalidateSession("deadbeef".repeat(8) + "zz");
    // The legitimate session survives an unverifiable logout attempt.
    expect(await validateSessionToken(token)).not.toBeNull();
  });
});
