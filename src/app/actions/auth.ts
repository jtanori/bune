"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { authenticateUserCredentials, registerCustomerAccount } from "@/modules/identity/auth-session";
import { verifyTOTPCode } from "@/modules/identity/totp";
import { SESSION_COOKIE_NAME } from "@/modules/auth/service";

export async function loginAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const locale = String(formData.get("locale") || "en");

  if (!email || !password) {
    redirect(`/${locale}/login?error=missing_fields`);
  }

  const user = await authenticateUserCredentials(email, password);
  if (!user) {
    redirect(`/${locale}/login?error=invalid_credentials`);
  }

  // Enforce TOTP when the account has MFA enabled.
  const [mfaRecord] = await db
    .select({ mfaEnabled: users.mfaEnabled, mfaSecret: users.mfaSecret })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  if (mfaRecord?.mfaEnabled) {
    const totpCode = String(formData.get("totp") || "").trim();
    if (!mfaRecord.mfaSecret || !verifyTOTPCode(mfaRecord.mfaSecret, totpCode)) {
      redirect(`/${locale}/login?error=invalid_totp`);
    }
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, JSON.stringify({ id: user.id, email: user.email, role: user.role }), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  if (user.role === "admin") {
    redirect(`/${locale}/admin`);
  }
  redirect(`/${locale}`);
}

export async function registerAction(formData: FormData): Promise<void> {
  const email = String(formData.get("email") || "").trim();
  const password = String(formData.get("password") || "");
  const locale = String(formData.get("locale") || "en");

  if (!email || password.length < 8) {
    redirect(`/${locale}/register?error=invalid_input`);
  }

  let user: { id: string; email: string; role: string };
  try {
    user = await registerCustomerAccount(email, password);
  } catch {
    redirect(`/${locale}/register?error=email_taken`);
  }

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE_NAME, JSON.stringify({ id: user.id, email: user.email, role: user.role }), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });

  redirect(`/${locale}`);
}

export async function logoutAction(formData: FormData): Promise<void> {
  const locale = String(formData.get("locale") || "en");
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
  redirect(`/${locale}`);
}
