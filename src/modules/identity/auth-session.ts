import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { db } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { eq } from "drizzle-orm";

export function hashPasswordScrypt(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

/**
 * Accepts both the canonical `scrypt:<salt>:<key>` format (modules/identity/password.ts)
 * and the legacy `<salt>:<key>` format written by earlier seeds.
 */
export function verifyPasswordScrypt(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  const isCanonical = parts.length === 3 && parts[0] === "scrypt";
  const salt = isCanonical ? parts[1] : parts.length === 2 ? parts[0] : undefined;
  const keyHex = isCanonical ? parts[2] : parts.length === 2 ? parts[1] : undefined;
  if (!salt || !keyHex) return false;

  try {
    const keyBuffer = Buffer.from(keyHex, "hex");
    const derivedBuffer = scryptSync(password, salt, 64);
    if (keyBuffer.length !== derivedBuffer.length) return false;
    return timingSafeEqual(keyBuffer, derivedBuffer);
  } catch {
    return false;
  }
}

export async function authenticateUserCredentials(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, normalizedEmail)).limit(1);

  if (!user || !user.passwordHash) {
    return null;
  }

  const valid = verifyPasswordScrypt(password, user.passwordHash);
  if (!valid) {
    return null;
  }

  return {
    id: user.id,
    email: user.email,
    role: user.role,
  };
}

export class AccountAlreadyExistsError extends Error {
  constructor() {
    super("Account with this email already exists");
    this.name = "AccountAlreadyExistsError";
  }
}

export async function registerCustomerAccount(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const [existing] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, normalizedEmail))
    .limit(1);

  if (existing) {
    throw new AccountAlreadyExistsError();
  }

  const passwordHash = hashPasswordScrypt(password);
  const [created] = await db
    .insert(users)
    .values({
      email: normalizedEmail,
      passwordHash,
      role: "customer",
    })
    .returning({
      id: users.id,
      email: users.email,
      role: users.role,
    });

  if (!created) {
    throw new Error("Failed to create customer account");
  }

  return created;
}
