import { cookies } from "next/headers";
import { db } from "@/infrastructure/db/client";
import { sessions, users } from "@/infrastructure/db/schema";
import { and, eq, gt } from "drizzle-orm";
import { verifyPassword, hashPassword } from "@/modules/identity/password";
import { type UserRole } from "@/modules/auth/permissions";

export { hashPassword, verifyPassword };

export const SESSION_COOKIE_NAME = "commerce_session_user";

export interface CurrentUser {
  id: string;
  email: string;
  role: UserRole;
}

export async function getUserForSessionToken(token: string): Promise<CurrentUser | null> {
  if (!token) return null;

  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.token, token), gt(sessions.expiresAt, new Date()), eq(users.isActive, true)))
    .limit(1);

  if (!row) return null;
  return { id: row.id, email: row.email, role: row.role as UserRole };
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;
  return getUserForSessionToken(token);
}
