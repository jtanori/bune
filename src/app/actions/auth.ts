"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { authenticateUserCredentials, registerCustomerAccount } from "@/modules/identity/auth-session";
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
