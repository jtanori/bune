import { cookies } from "next/headers";
import { db } from "@/infrastructure/db/client";
import { sessions, users } from "@/infrastructure/db/schema";
import { and, eq, gt } from "drizzle-orm";
import { verifyPassword, hashPassword } from "@/modules/identity/password";
import { type UserRole } from "@/modules/auth/permissions";
import { sessionLookupKey } from "@/modules/identity/service";
import { recordSessionRejection } from "./session-security";

export { hashPassword, verifyPassword };

export const SESSION_COOKIE_NAME = "commerce_session_user";

export interface CurrentUser {
  id: string;
  email: string;
  role: UserRole;
}

export type SessionValidation =
  | { status: "valid"; user: CurrentUser }
  | { status: "missing" | "revoked_or_rotated" | "unknown"; user: null };

/** Deleted/unknown, expired and inactive sessions cannot be distinguished after
 * deletion; invalid signatures may be forged or signed with a rotated key. */
export async function inspectSessionToken(token: string | null | undefined, database: typeof db = db): Promise<SessionValidation> {
  if (token == null) return { status: "missing", user: null };
  const sid = sessionLookupKey(token);
  if (!sid) {
    await recordSessionRejection("revoked_or_rotated", database);
    return { status: "revoked_or_rotated", user: null };
  }
  const [row] = await database.select({ id: users.id, email: users.email, role: users.role })
    .from(sessions).innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.token, sid), gt(sessions.expiresAt, new Date()), eq(users.isActive, true)))
    .limit(1);
  if (!row) {
    await recordSessionRejection("unknown", database);
    return { status: "unknown", user: null };
  }
  return { status: "valid", user: { id: row.id, email: row.email, role: row.role as UserRole } };
}

export async function getUserForSessionToken(token: string): Promise<CurrentUser | null> {
  return (await inspectSessionToken(token)).user;
}

/** The presented cookie token, for handlers that must revalidate in a transaction. */
export async function getCurrentSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  return (await inspectSessionToken(await getCurrentSessionToken())).user;
}
