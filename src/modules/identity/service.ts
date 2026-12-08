import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { users, sessions } from "@/infrastructure/db/schema";
import { type UserRole } from "@/modules/auth/permissions";
import { hashPassword, verifyPassword } from "./password";
import { signSessionToken, verifySessionToken } from "@/modules/auth/session-token";
import { recordSessionRejection } from "@/modules/auth/session-security";

/**
 * Roles that may be created through registration.
 *
 * `owner` is deliberately absent: becoming an owner is a governed, audited
 * action (`scripts/promote-owner.ts`, owner-governance), never a side effect of
 * signing up. `collaborator` is not self-serviceable either.
 */
export const REGISTRATION_ROLES = ["customer", "admin"] as const;
export type RegistrationRole = (typeof REGISTRATION_ROLES)[number];

export interface RegisterInput {
  email: string;
  password: string;
  role?: RegistrationRole;
}

export interface UserDTO {
  id: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export async function registerUser(input: RegisterInput): Promise<UserDTO> {
  // `RegisterInput` stops typed callers; this stops an untyped or cast one.
  // The check runs before any query, so a rejected role can never touch the
  // database — and cannot be used to probe whether an email is registered.
  const role: RegistrationRole = input.role ?? "customer";
  if (!REGISTRATION_ROLES.includes(role)) {
    throw new Error("Invalid registration role");
  }

  const existing = await db.query.users.findFirst({
    where: eq(users.email, input.email.toLowerCase().trim()),
  });

  if (existing) {
    throw new Error("A user with this email already exists");
  }

  const hashedPassword = await hashPassword(input.password);

  const [newUser] = await db
    .insert(users)
    .values({
      email: input.email.toLowerCase().trim(),
      passwordHash: hashedPassword,
      role,
    })
    .returning();

  if (!newUser) throw new Error("Failed to create user record");

  return {
    id: newUser.id,
    email: newUser.email,
    role: newUser.role as UserRole,
    isActive: newUser.isActive,
  };
}

export async function authenticateUser(
  email: string,
  plainPass: string
): Promise<{ user: UserDTO; sessionToken: string }> {
  const user = await db.query.users.findFirst({
    where: eq(users.email, email.toLowerCase().trim()),
  });

  if (!user || !user.passwordHash) {
    throw new Error("Invalid email or password");
  }

  const isValid = await verifyPassword(plainPass, user.passwordHash);
  if (!isValid) {
    throw new Error("Invalid email or password");
  }

  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

  await db.insert(sessions).values({
    userId: user.id,
    token,
    expiresAt,
  });

  return {
    user: {
      id: user.id,
      email: user.email,
      role: user.role as UserRole,
      isActive: user.isActive,
    },
    sessionToken: token,
  };
}

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Issues a signed session token (ISS-212).
 *
 * The row keeps storing the bare 32-byte random `sid`; the browser receives
 * `v1.<sid>.<hmac>`. Verification happens before the lookup, so the MAC is the
 * only thing that has to be right for a token to be considered at all, and a
 * `BETTER_AUTH_SECRET` rotation invalidates every issued token at once.
 */
export async function createSessionToken(userId: string, database: typeof db = db): Promise<string> {
  const sid = randomBytes(32).toString("hex");
  const token = signSessionToken(sid);
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await database.insert(sessions).values({ userId, token: sid, expiresAt });
  return token;
}

/**
 * Maps a presented token to the stored `sid`, or null when it cannot be
 * trusted. Signed tokens must verify; legacy bare-hex tokens are accepted only
 * while `SESSION_TOKEN_LEGACY_ACCEPT` is not `"false"`.
 */
export function sessionLookupKey(token: string): string | null {
  const verification = verifySessionToken(token);
  return verification.ok ? verification.sid : null;
}

export async function validateSessionToken(token: string): Promise<UserDTO | null> {
  const sid = sessionLookupKey(token);
  if (!sid) {
    await recordSessionRejection("revoked_or_rotated");
    return null;
  }

  const session = await db.query.sessions.findFirst({
    where: eq(sessions.token, sid),
    with: { user: true },
  });

  if (!session || !session.user || !session.user.isActive) {
    await recordSessionRejection("unknown");
    return null;
  }
  if (session.expiresAt < new Date()) {
    await db.delete(sessions).where(eq(sessions.token, sid));
    await recordSessionRejection("unknown");
    return null;
  }

  return {
    id: session.user.id,
    email: session.user.email,
    role: session.user.role as UserRole,
    isActive: session.user.isActive,
  };
}

export async function invalidateSession(token: string): Promise<void> {
  const sid = sessionLookupKey(token);
  // An unverifiable token names no row we issued, so there is nothing to delete.
  if (!sid) return;
  await db.delete(sessions).where(eq(sessions.token, sid));
}

export const identityService = {
  register: registerUser,
  authenticate: authenticateUser,
  validateSession: validateSessionToken,
  invalidateSession,
};
