import { cookies } from "next/headers";
import { db } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";
import { verifyPassword, hashPassword } from "@/modules/identity/password";

export { hashPassword, verifyPassword };

export const SESSION_COOKIE_NAME = "commerce_session_user";

export interface CurrentUser {
  id: string;
  email: string;
  role: "customer" | "collaborator" | "admin";
}

export async function getCurrentUser(): Promise<CurrentUser | null> {
  const cookieStore = await cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME);

  if (!sessionCookie?.value) {
    return null;
  }

  try {
    const parsed = JSON.parse(sessionCookie.value) as { id?: string; email?: string; role?: string };
    if (!parsed.id || !parsed.email || !parsed.role) {
      return null;
    }

    const [user] = await db
      .select({
        id: users.id,
        email: users.email,
        role: users.role,
      })
      .from(users)
      .where(eq(users.id, parsed.id))
      .limit(1);

    if (!user) {
      return null;
    }

    return {
      id: user.id,
      email: user.email,
      role: user.role as "customer" | "collaborator" | "admin",
    };
  } catch {
    return null;
  }
}
