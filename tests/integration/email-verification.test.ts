import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { emailVerificationTokens, sessions, users } from "@/infrastructure/db/schema";
import { createSessionToken } from "@/modules/identity/service";
import {
  buildEmailVerificationUrl,
  confirmEmailVerification,
  EmailVerificationError,
  issueEmailVerificationToken,
} from "@/modules/privacy/email-verification";
import { renderEmailVerificationEmail } from "@/modules/email/templates/email-verification";

const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
const firstEmail = `verify-a-${suffix}@example.test`;
const secondEmail = `verify-b-${suffix}@example.test`;
const changedEmail = `verify-changed-${suffix}@example.test`;
const NOW = new Date("2026-01-05T09:00:00.000Z");

let firstId: string;
let secondId: string;

beforeAll(async () => {
  const inserted = await db
    .insert(users)
    .values([
      { email: firstEmail, role: "customer" },
      { email: secondEmail, role: "customer" },
    ])
    .returning({ id: users.id, email: users.email });
  firstId = inserted.find((row) => row.email === firstEmail)!.id;
  secondId = inserted.find((row) => row.email === secondEmail)!.id;
  await db
    .update(users)
    .set({ emailVerifiedAt: null })
    .where(inArray(users.id, [firstId, secondId]));
});

afterAll(async () => {
  await db.delete(users).where(inArray(users.id, [firstId, secondId]));
});

describe("Integration: email verification and change", () => {
  it("verifies the current address with a single-use token", async () => {
    const issued = await issueEmailVerificationToken({
      userId: firstId,
      email: firstEmail,
      purpose: "verify",
      now: NOW,
    });
    expect(issued.expiresAt.toISOString()).toBe("2026-01-06T09:00:00.000Z");

    const confirmed = await confirmEmailVerification({
      token: issued.token,
      now: new Date("2026-01-05T10:00:00.000Z"),
    });
    expect(confirmed).toMatchObject({ userId: firstId, email: firstEmail, purpose: "verify" });

    const [user] = await db.select().from(users).where(eq(users.id, firstId)).limit(1);
    expect(user?.emailVerifiedAt).toBeInstanceOf(Date);

    await expect(
      confirmEmailVerification({ token: issued.token, now: new Date("2026-01-05T10:01:00.000Z") }),
    ).rejects.toMatchObject({ code: "invalid_token" });
  });

  it("changes the address only after confirmation and revokes sessions", async () => {
    await createSessionToken(firstId);
    const issued = await issueEmailVerificationToken({
      userId: firstId,
      email: changedEmail,
      purpose: "change_email",
      now: NOW,
    });

    const [before] = await db.select().from(users).where(eq(users.id, firstId)).limit(1);
    expect(before?.email).toBe(firstEmail);

    const confirmed = await confirmEmailVerification({
      token: issued.token,
      now: new Date("2026-01-05T10:00:00.000Z"),
    });
    expect(confirmed).toMatchObject({ purpose: "change_email", email: changedEmail });

    const [after] = await db.select().from(users).where(eq(users.id, firstId)).limit(1);
    expect(after).toMatchObject({ email: changedEmail });
    expect(after?.emailVerifiedAt).toBeInstanceOf(Date);

    const remaining = await db
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, firstId));
    expect(remaining).toHaveLength(0);
  });

  it("rejects an address another account already owns", async () => {
    const issued = await issueEmailVerificationToken({
      userId: secondId,
      email: changedEmail,
      purpose: "change_email",
      now: NOW,
    });
    await expect(
      confirmEmailVerification({ token: issued.token, now: new Date("2026-01-05T10:00:00.000Z") }),
    ).rejects.toMatchObject({ code: "email_taken" });
  });

  it("rejects an expired token", async () => {
    const issued = await issueEmailVerificationToken({
      userId: secondId,
      email: secondEmail,
      purpose: "verify",
      now: NOW,
    });
    await expect(
      confirmEmailVerification({ token: issued.token, now: new Date("2026-01-07T09:00:01.000Z") }),
    ).rejects.toBeInstanceOf(EmailVerificationError);
  });

  it("consumes older tokens for the same purpose", async () => {
    const first = await issueEmailVerificationToken({
      userId: secondId,
      email: secondEmail,
      purpose: "verify",
      now: NOW,
    });
    const second = await issueEmailVerificationToken({
      userId: secondId,
      email: secondEmail,
      purpose: "verify",
      now: new Date("2026-01-05T09:30:00.000Z"),
    });
    await expect(
      confirmEmailVerification({ token: first.token, now: new Date("2026-01-05T10:00:00.000Z") }),
    ).rejects.toMatchObject({ code: "invalid_token" });
    await expect(
      confirmEmailVerification({ token: second.token, now: new Date("2026-01-05T10:00:00.000Z") }),
    ).resolves.toMatchObject({ purpose: "verify" });

    const rows = await db
      .select({ consumedAt: emailVerificationTokens.consumedAt })
      .from(emailVerificationTokens)
      .where(
        and(
          eq(emailVerificationTokens.userId, secondId),
          eq(emailVerificationTokens.purpose, "verify"),
        ),
      );
    expect(rows.every((row) => row.consumedAt !== null)).toBe(true);
  });
});

describe("Unit: verification email rendering", () => {
  it("builds the locale-specific account link", () => {
    expect(buildEmailVerificationUrl("es-MX", "abc")).toBe(
      "http://localhost:3000/es-MX/account/verify-email?token=abc",
    );
    expect(buildEmailVerificationUrl("fr", "abc")).toContain("/en/account/verify-email");
  });

  it("escapes the link and rejects relative URLs", () => {
    const rendered = renderEmailVerificationEmail({
      locale: "en",
      url: "https://store.test/verify?token=a&b=<x>",
      purpose: "verify",
    });
    expect(rendered.html).toContain("&amp;b=&lt;x&gt;");
    expect(rendered.text).toContain("https://store.test/verify");
    expect(() =>
      renderEmailVerificationEmail({ locale: "en", url: "/relative", purpose: "verify" }),
    ).toThrow(/absolute/);
  });
});
