import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db, type Database } from "@/infrastructure/db/client";
import {
  adminAuditLog,
  emailVerificationTokens,
  sessions,
  users,
} from "@/infrastructure/db/schema";
import { emailService } from "@/modules/email/service";
import { renderEmailVerificationEmail } from "@/modules/email/templates/email-verification";
import { brandConfig } from "@/config/brand";

/**
 * Email verification and self-serve email change (ISS-163 / ADR-043).
 *
 * Ownership is proven by a single-use token sent to the address, never by the
 * typed value. The raw token is returned only to the caller that sends the mail;
 * the database stores a SHA-256 hash. A new token for the same user+purpose
 * consumes the previous one.
 */

export const EMAIL_TOKEN_PURPOSES = ["verify", "change_email"] as const;
export type EmailTokenPurpose = (typeof EMAIL_TOKEN_PURPOSES)[number];

export type EmailVerificationErrorCode =
  | "invalid_email"
  | "invalid_token"
  | "expired_token"
  | "email_changed"
  | "email_taken"
  | "send_failed";

export class EmailVerificationError extends Error {
  readonly code: EmailVerificationErrorCode;

  constructor(code: EmailVerificationErrorCode, message: string) {
    super(message);
    this.name = "EmailVerificationError";
    this.code = code;
  }
}

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

function normalizeEmail(value: string): string {
  const email = value.trim().toLowerCase();
  if (email.length < 3 || email.length > 255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new EmailVerificationError("invalid_email", "A valid email address is required");
  }
  return email;
}

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function appBaseUrl(): string {
  const configured = process.env.APP_URL ?? process.env.NEXT_PUBLIC_APP_URL;
  return (configured && configured.trim()) || "http://localhost:3000";
}

export interface IssuedEmailToken {
  token: string;
  expiresAt: Date;
  tokenId: string;
}

/** Issues a single-use token and consumes previous tokens for the same purpose. */
export async function issueEmailVerificationToken(input: {
  userId: string;
  email: string;
  purpose: EmailTokenPurpose;
  now?: Date;
  database?: Database;
}): Promise<IssuedEmailToken> {
  const email = normalizeEmail(input.email);
  if (!(EMAIL_TOKEN_PURPOSES as readonly string[]).includes(input.purpose)) {
    throw new EmailVerificationError("invalid_token", "Unknown email token purpose");
  }
  const now = input.now ?? new Date();
  const expiresAt = new Date(now.getTime() + TOKEN_TTL_MS);
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashToken(token);
  const database = input.database ?? db;

  const created = await database.transaction(async (tx) => {
    await tx
      .update(emailVerificationTokens)
      .set({ consumedAt: now })
      .where(
        and(
          eq(emailVerificationTokens.userId, input.userId),
          eq(emailVerificationTokens.purpose, input.purpose),
          isNull(emailVerificationTokens.consumedAt),
        ),
      );

    const [row] = await tx
      .insert(emailVerificationTokens)
      .values({ userId: input.userId, email, tokenHash, purpose: input.purpose, expiresAt })
      .returning({ id: emailVerificationTokens.id });
    if (!row) throw new Error("Failed to create email verification token");
    return row;
  });

  return { token, expiresAt, tokenId: created.id };
}

export interface ConfirmedEmailToken {
  userId: string;
  email: string;
  purpose: EmailTokenPurpose;
}

/**
 * Confirms a token. `verify` only marks the current address verified; a change
 * also swaps the account email and revokes every session (the old address could
 * still be used by another browser).
 */
export async function confirmEmailVerification(input: {
  token: string;
  now?: Date;
  database?: Database;
}): Promise<ConfirmedEmailToken> {
  const now = input.now ?? new Date();
  const tokenHash = hashToken(input.token.trim());
  const database = input.database ?? db;

  return database.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(emailVerificationTokens)
      .where(eq(emailVerificationTokens.tokenHash, tokenHash))
      .limit(1)
      .for("update");
    if (!row || row.consumedAt) {
      throw new EmailVerificationError("invalid_token", "This email link is not valid");
    }
    if (row.expiresAt.getTime() <= now.getTime()) {
      throw new EmailVerificationError("expired_token", "This email link has expired");
    }
    if (!(EMAIL_TOKEN_PURPOSES as readonly string[]).includes(row.purpose)) {
      throw new EmailVerificationError("invalid_token", "This email link is not valid");
    }

    const [user] = await tx
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, row.userId))
      .limit(1)
      .for("update");
    if (!user) throw new EmailVerificationError("invalid_token", "This email link is not valid");

    if (row.purpose === "verify") {
      if (user.email.toLowerCase() !== row.email.toLowerCase()) {
        throw new EmailVerificationError(
          "email_changed",
          "The account email changed after this link was sent",
        );
      }
      await tx
        .update(users)
        .set({ emailVerifiedAt: now, updatedAt: now })
        .where(eq(users.id, user.id));
    } else {
      const [taken] = await tx
        .select({ id: users.id })
        .from(users)
        .where(and(sql`lower(${users.email}) = ${row.email}`, sql`${users.id} <> ${user.id}`))
        .limit(1);
      if (taken) {
        throw new EmailVerificationError("email_taken", "That email is already in use");
      }
      await tx
        .update(users)
        .set({ email: row.email, emailVerifiedAt: now, updatedAt: now })
        .where(eq(users.id, user.id));
      await tx.delete(sessions).where(eq(sessions.userId, user.id));
    }

    await tx
      .update(emailVerificationTokens)
      .set({ consumedAt: now })
      .where(eq(emailVerificationTokens.id, row.id));

    await tx.insert(adminAuditLog).values({
      actorUserId: user.id,
      action: row.purpose === "verify" ? "identity.email_verified" : "identity.email_changed",
      entityType: "user",
      entityId: user.id,
      before: null,
      after: { purpose: row.purpose },
    });

    return {
      userId: user.id,
      email: row.email,
      purpose: row.purpose as EmailTokenPurpose,
    };
  });
}

/** Builds the absolute link. Kept separate so tests can assert the path. */
export function buildEmailVerificationUrl(locale: string, token: string): string {
  const safeLocale = locale === "es-MX" ? "es-MX" : "en";
  return `${appBaseUrl().replace(/\/$/, "")}/${safeLocale}/account/verify-email?token=${encodeURIComponent(token)}`;
}

/**
 * Issues and sends a verification email. If delivery fails the token is consumed
 * so a dead link is not left usable; the caller surfaces a retryable error.
 */
export async function sendEmailVerification(input: {
  userId: string;
  email: string;
  purpose: EmailTokenPurpose;
  locale: string;
  now?: Date;
  database?: Database;
}): Promise<{ expiresAt: Date }> {
  const issued = await issueEmailVerificationToken({
    userId: input.userId,
    email: input.email,
    purpose: input.purpose,
    now: input.now,
    database: input.database,
  });
  const url = buildEmailVerificationUrl(input.locale, issued.token);
  const rendered = renderEmailVerificationEmail({
    locale: input.locale,
    url,
    purpose: input.purpose,
    storeName: brandConfig.name,
  });

  try {
    await emailService.send({
      to: input.email,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
    });
  } catch {
    await (input.database ?? db)
      .update(emailVerificationTokens)
      .set({ consumedAt: input.now ?? new Date() })
      .where(eq(emailVerificationTokens.id, issued.tokenId));
    throw new EmailVerificationError("send_failed", "The verification email could not be sent");
  }

  return { expiresAt: issued.expiresAt };
}
