import React from "react";
import Link from "next/link";
import { AuthTemplate } from "@/components/surfaces/auth-template";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { getTranslations } from "next-intl/server";
import { loginAction } from "@/app/actions";

interface LoginPageProps {
  params: Promise<{ locale: string }>;
}

export default async function LoginPage({ params }: LoginPageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Auth" });

  return (
    <AuthTemplate
      locale={locale}
      title={t("signInTitle")}
      description={t("signInSubtitle")}
      footer={
        <p className="text-center text-sm text-fg-muted">
          {t("noAccount")}{" "}
          <Link
            href={`/${locale}/register`}
            className="font-semibold text-fg-link hover:text-fg-link-hover"
          >
            {t("createAccountLink")}
          </Link>
        </p>
      }
    >
      <form action={loginAction} className="mt-6 space-y-4">
        <input type="hidden" name="locale" value={locale} />

        <Field htmlFor="email" label={t("email")} required>
          <Input id="email" name="email" type="email" required autoComplete="email" />
        </Field>

        <Field htmlFor="password" label={t("password")} required>
          <Input
            id="password"
            name="password"
            type="password"
            required
            autoComplete="current-password"
          />
        </Field>

        <Field htmlFor="totp" label={t("totpLabel")}>
          <Input
            id="totp"
            name="totp"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
          />
        </Field>

        <Button type="submit" className="w-full">
          {t("signInButton")}
        </Button>
      </form>
    </AuthTemplate>
  );
}
