import { describe, it, expect, beforeEach, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { users, sessions } from "@/infrastructure/db/schema";
import { registerCustomerAccount } from "@/modules/identity/auth-session";
import {
  generateTwoFactorSecret,
  generateTOTPCode,
  generateTOTPCodeAtStep,
} from "@/modules/identity/totp";
import { SESSION_COOKIE_NAME, getUserForSessionToken } from "@/modules/auth/service";
import { loginAction } from "@/app/actions/auth";

/**
 * ISS-101 AC-4: integration coverage for TOTP MFA enforcement at sign-in.
 *
 * Runs against the live PostgreSQL that CI seeds (Gate 4 executes after the
 * "Run Database Migrations & Seed" step). Every layer under test is real:
 * scrypt credential verification, the RFC 6238 TOTP module, the real
 * `loginAction` server action, real session rows, and the real `redirect()`
 * throw (digest format verified empirically: "NEXT_REDIRECT;replace;<url>;307;").
 *
 * The ONLY mocked surface is the `next/headers` cookie sink: `cookies()` has
 * no request scope to attach to when a server action is invoked directly
 * from vitest, so the mock captures the session cookie the action writes.
 * It replaces framework plumbing, not any behavior under test.
 */
const { cookieJar } = vi.hoisted(() => ({
  cookieJar: new Map<string, { value: string }>(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: (name: string, value: string) => {
      cookieJar.set(name, { value });
    },
    get: (name: string) =>
      cookieJar.has(name) ? { name, value: cookieJar.get(name)!.value } : undefined,
    has: (name: string) => cookieJar.has(name),
    delete: (name: string) => {
      cookieJar.delete(name);
    },
  }),
}));

const PASSWORD = "MfaStrong!2345";
let seq = 0;

async function registerUnique() {
  seq += 1;
  return registerCustomerAccount(`mfa-it-${Date.now()}-${seq}@example.com`, PASSWORD);
}

async function enableMfa(userId: string, secret: string | null) {
  await db
    .update(users)
    .set({ mfaEnabled: true, mfaSecret: secret, updatedAt: new Date() })
    .where(eq(users.id, userId));
}

async function sessionCount(userId: string): Promise<number> {
  const rows = await db
    .select({ id: sessions.id })
    .from(sessions)
    .where(eq(sessions.userId, userId));
  return rows.length;
}

function loginForm(fields: Record<string, string> = {}): FormData {
  const fd = new FormData();
  fd.set("locale", "en");
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

/** Awaits a loginAction call and returns the redirect target URL. */
async function captureRedirect(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (err) {
    const digest = (err as { digest?: unknown }).digest;
    if (typeof digest === "string" && digest.startsWith("NEXT_REDIRECT")) {
      return decodeURIComponent(digest.split(";")[2] ?? "");
    }
    throw err;
  }
  throw new Error("expected loginAction to redirect, but it resolved normally");
}

describe("Integration: MFA enforcement at sign-in (ISS-101)", () => {
  beforeEach(() => {
    cookieJar.clear();
  });

  it("AC1: signs in with email + password only when MFA is disabled", async () => {
    const user = await registerUnique();

    const url = await captureRedirect(
      loginAction(loginForm({ email: user.email, password: PASSWORD })),
    );

    expect(url).toBe("/en");
    const token = cookieJar.get(SESSION_COOKIE_NAME)?.value;
    expect(token, "session cookie was not set on successful login").toBeDefined();
    const current = await getUserForSessionToken(token!);
    expect(current?.email).toBe(user.email);
    expect(await sessionCount(user.id)).toBe(1);
  });

  it("AC2: rejects an MFA-enabled user who submits no TOTP code (fail closed, no session)", async () => {
    const user = await registerUnique();
    const secret = generateTwoFactorSecret();
    await enableMfa(user.id, secret);

    const url = await captureRedirect(
      loginAction(loginForm({ email: user.email, password: PASSWORD })),
    );

    expect(url).toContain("/en/login");
    expect(url).toContain("error=invalid_totp");
    expect(await sessionCount(user.id)).toBe(0);
    expect(cookieJar.has(SESSION_COOKIE_NAME)).toBe(false);
  });

  it("AC2: rejects a TOTP code outside the ±1 step drift window", async () => {
    const user = await registerUnique();
    const secret = generateTwoFactorSecret();
    await enableMfa(user.id, secret);
    // verifyTOTPCode tolerates ±1 step; two steps back is always invalid.
    const staleCode = generateTOTPCodeAtStep(secret, -2);

    const url = await captureRedirect(
      loginAction(loginForm({ email: user.email, password: PASSWORD, totp: staleCode })),
    );

    expect(url).toContain("error=invalid_totp");
    expect(await sessionCount(user.id)).toBe(0);
  });

  it("AC2: fails closed when MFA is enabled but the secret is missing", async () => {
    const user = await registerUnique();
    await enableMfa(user.id, null);

    // Any submitted code must be irrelevant: the !mfaSecret guard rejects first.
    const url = await captureRedirect(
      loginAction(loginForm({ email: user.email, password: PASSWORD, totp: "123456" })),
    );

    expect(url).toContain("error=invalid_totp");
    expect(await sessionCount(user.id)).toBe(0);
  });

  it("AC3: signs in with a valid current TOTP code and issues a working session", async () => {
    const user = await registerUnique();
    const secret = generateTwoFactorSecret();
    await enableMfa(user.id, secret);
    const code = generateTOTPCode(secret);

    const url = await captureRedirect(
      loginAction(loginForm({ email: user.email, password: PASSWORD, totp: code })),
    );

    expect(url).toBe("/en");
    const token = cookieJar.get(SESSION_COOKIE_NAME)?.value;
    expect(token, "session cookie was not set on successful MFA login").toBeDefined();
    const current = await getUserForSessionToken(token!);
    expect(current?.email).toBe(user.email);
    expect(await sessionCount(user.id)).toBe(1);
  });
});