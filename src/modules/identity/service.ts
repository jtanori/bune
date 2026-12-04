import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { users, sessions } from "@/infrastructure/db/schema";
import { type UserRole } from "@/modules/auth/permissions";
import { hashPassword, verifyPassword } from "./password";

export interface RegisterInput {
  email: string;
  password: string;
  role?: "customer" | "admin";
}

export interface UserDTO {
  id: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export async function registerUser(input: RegisterInput): Promise<UserDTO> {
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
      role: input.role ?? "customer",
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

export async function createSessionToken(userId: string): Promise<string> {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  await db.insert(sessions).values({ userId, token, expiresAt });
  return token;
}

export async function validateSessionToken(token: string): Promise<UserDTO | null> {
  if (!token) return null;

  const session = await db.query.sessions.findFirst({
    where: eq(sessions.token, token),
    with: { user: true },
  });

  if (!session || !session.user) return null;
  if (session.expiresAt < new Date()) {
    await db.delete(sessions).where(eq(sessions.id, session.id));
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
  await db.delete(sessions).where(eq(sessions.token, token));
}

export const identityService = {
  register: registerUser,
  authenticate: authenticateUser,
  validateSession: validateSessionToken,
  invalidateSession,
};
