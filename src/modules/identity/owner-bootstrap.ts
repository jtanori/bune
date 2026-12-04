import { createHash, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { adminAuditLog, appSettings, users } from "@/infrastructure/db/schema";
import { type UserRole } from "@/modules/auth/permissions";
import {
  countActiveOwners,
  OWNER_GOVERNANCE_KEY,
  type Database,
} from "@/modules/authorization/owner-governance";

export type OwnerClaimErrorCode =
  "unavailable" | "email" | "token" | "owner_exists" | "not_found" | "inactive";

export class OwnerClaimError extends Error {
  constructor(
    public readonly code: OwnerClaimErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "OwnerClaimError";
  }
}

type Env = NodeJS.ProcessEnv | Record<string, string | undefined>;

function configuredToken(env: Env): string | undefined {
  const value = env.OWNER_SETUP_TOKEN?.trim();
  return value && value.length > 0 ? value : undefined;
}

export function isOwnerSetupConfigured(env: Env = process.env): boolean {
  return Boolean(configuredToken(env));
}

/** When OWNER_SETUP_EMAIL is set, only that address may claim ownership. */
export function ownerSetupEmailAllowed(email: string, env: Env = process.env): boolean {
  const configured = env.OWNER_SETUP_EMAIL?.trim().toLowerCase();
  if (!configured) return true;
  return email.trim().toLowerCase() === configured;
}

/**
 * Constant-time token comparison. Hashing first gives both inputs the same
 * length regardless of what the client submitted.
 */
export function ownerSetupTokensMatch(submitted: string, configured: string): boolean {
  const submittedDigest = createHash("sha256").update(submitted).digest();
  const configuredDigest = createHash("sha256").update(configured).digest();
  return timingSafeEqual(submittedDigest, configuredDigest);
}

export interface ClaimOwnershipInput {
  userId: string;
  email: string;
  token: string;
  env?: Env;
}

/**
 * Promote the authenticated user to owner exactly once. The zero-owner check
 * and the write happen under the `owner_governance` row lock, so two concurrent
 * claims cannot both succeed.
 */
export async function claimOwnership(
  input: ClaimOwnershipInput,
  database: Database = db,
): Promise<{ promoted: boolean }> {
  const env = input.env ?? process.env;
  const token = configuredToken(env);
  if (!token) {
    throw new OwnerClaimError("unavailable", "Owner setup is not configured");
  }
  if (!ownerSetupEmailAllowed(input.email, env)) {
    throw new OwnerClaimError("email", "This account is not allowed to claim ownership");
  }
  if (!ownerSetupTokensMatch(input.token, token)) {
    throw new OwnerClaimError("token", "Invalid owner setup token");
  }

  return database.transaction(async (tx) => {
    await tx.execute(
      sql`insert into app_settings (key, value) values (${OWNER_GOVERNANCE_KEY}, '{}'::jsonb) on conflict (key) do nothing`,
    );
    await tx.execute(
      sql`select 1 from app_settings where key = ${OWNER_GOVERNANCE_KEY} for update`,
    );

    const owners = await countActiveOwners(tx);
    if (owners > 0) {
      throw new OwnerClaimError("owner_exists", "An owner already exists");
    }

    const [user] = await tx.select().from(users).where(eq(users.id, input.userId)).limit(1);
    if (!user) {
      throw new OwnerClaimError("not_found", "User not found");
    }
    if (!user.isActive) {
      throw new OwnerClaimError("inactive", "Inactive users cannot claim ownership");
    }

    const previousRole = user.role as UserRole;
    await tx
      .update(users)
      .set({ role: "owner", updatedAt: new Date() })
      .where(eq(users.id, user.id));

    await tx.insert(adminAuditLog).values({
      actorUserId: user.id,
      action: "owner.bootstrap",
      entityType: "user",
      entityId: user.id,
      before: { role: previousRole },
      after: { role: "owner" },
    });

    return { promoted: true };
  });
}
