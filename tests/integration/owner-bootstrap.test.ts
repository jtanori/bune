import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, users } from "@/infrastructure/db/schema";
import { claimOwnership, OwnerClaimError } from "@/modules/identity/owner-bootstrap";
import { countActiveOwners } from "@/modules/authorization/owner-governance";

const suffix = `${Date.now()}-owner-bootstrap`;
const email = (name: string) => `${name}-${suffix}@example.com`;
const TOKEN = "test-owner-setup-token-32-bytes-long";
const OWNER_EMAIL = email("claimant");

describe("Integration: Vercel-safe owner claim (OWN-AC-06)", () => {
  let claimantId: string;
  let inactiveId: string;
  let otherId: string;
  let previousOwners: Array<{ id: string; role: string; isActive: boolean }> = [];
  const createdIds: string[] = [];

  beforeAll(async () => {
    await db.execute(
      sql`insert into app_settings (key, value) values ('owner_governance', '{}'::jsonb) on conflict (key) do nothing`,
    );

    previousOwners = await db
      .select({ id: users.id, role: users.role, isActive: users.isActive })
      .from(users)
      .where(eq(users.role, "owner"));
    if (previousOwners.length > 0) {
      await db.update(users).set({ role: "admin" }).where(eq(users.role, "owner"));
    }

    const [claimant] = await db
      .insert(users)
      .values({ email: OWNER_EMAIL, passwordHash: "test-only", role: "customer" })
      .returning({ id: users.id });
    claimantId = claimant!.id;
    createdIds.push(claimantId);

    const [inactive] = await db
      .insert(users)
      .values({
        email: email("inactive"),
        passwordHash: "test-only",
        role: "customer",
        isActive: false,
      })
      .returning({ id: users.id });
    inactiveId = inactive!.id;
    createdIds.push(inactiveId);

    const [other] = await db
      .insert(users)
      .values({ email: email("other"), passwordHash: "test-only", role: "customer" })
      .returning({ id: users.id });
    otherId = other!.id;
    createdIds.push(otherId);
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

  it("rejects a wrong token without promoting", async () => {
    await expect(
      claimOwnership({
        userId: claimantId,
        email: OWNER_EMAIL,
        token: "wrong-token",
        env: { OWNER_SETUP_TOKEN: TOKEN, OWNER_SETUP_EMAIL: OWNER_EMAIL },
      }),
    ).rejects.toMatchObject({ code: "token" satisfies OwnerClaimError["code"] });

    const [row] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, claimantId))
      .limit(1);
    expect(row?.role).toBe("customer");
    expect(await countActiveOwners()).toBe(0);
  });

  it("rejects a mismatched email", async () => {
    await expect(
      claimOwnership({
        userId: claimantId,
        email: OWNER_EMAIL,
        token: TOKEN,
        env: { OWNER_SETUP_TOKEN: TOKEN, OWNER_SETUP_EMAIL: "someone-else@example.com" },
      }),
    ).rejects.toMatchObject({ code: "email" satisfies OwnerClaimError["code"] });
  });

  it("rejects an inactive account", async () => {
    await expect(
      claimOwnership({
        userId: inactiveId,
        email: email("inactive"),
        token: TOKEN,
        env: { OWNER_SETUP_TOKEN: TOKEN },
      }),
    ).rejects.toMatchObject({ code: "inactive" satisfies OwnerClaimError["code"] });
  });

  it("promotes the authenticated user and writes an audit row", async () => {
    const result = await claimOwnership({
      userId: claimantId,
      email: OWNER_EMAIL,
      token: TOKEN,
      env: { OWNER_SETUP_TOKEN: TOKEN, OWNER_SETUP_EMAIL: OWNER_EMAIL },
    });
    expect(result.promoted).toBe(true);

    const [row] = await db
      .select({ role: users.role })
      .from(users)
      .where(eq(users.id, claimantId))
      .limit(1);
    expect(row?.role).toBe("owner");
    expect(await countActiveOwners()).toBe(1);

    const [audit] = await db
      .select()
      .from(adminAuditLog)
      .where(eq(adminAuditLog.entityId, claimantId))
      .limit(1);
    expect(audit?.action).toBe("owner.bootstrap");
    expect(audit?.actorUserId).toBe(claimantId);
    expect(audit?.after).toEqual({ role: "owner" });
  });

  it("is inert once an owner exists", async () => {
    await expect(
      claimOwnership({
        userId: otherId,
        email: email("other"),
        token: TOKEN,
        env: { OWNER_SETUP_TOKEN: TOKEN },
      }),
    ).rejects.toMatchObject({ code: "owner_exists" satisfies OwnerClaimError["code"] });

    expect(await countActiveOwners()).toBe(1);
  });
});
