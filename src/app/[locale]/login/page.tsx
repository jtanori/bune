import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { loginAction } from "@/app/actions";

interface LoginPageProps {
  params: Promise<{ locale: string }>;
}

export default async function LoginPage({ params }: LoginPageProps) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Auth" });

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6 lg:px-8">
      <div className="rounded-2xl border border-neutral-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-extrabold tracking-tight text-neutral-900">{t("signInTitle")}</h1>
        <p className="mt-2 text-sm text-neutral-600">{t("signInSubtitle")}</p>

        <form action={loginAction} className="mt-6 space-y-4">
          <input type="hidden" name="locale" value={locale} />

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-neutral-700">
              {t("email")}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              required
              autoComplete="email"
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-neutral-900 shadow-sm focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-focus"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-neutral-700">
              {t("password")}
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              autoComplete="current-password"
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-neutral-900 shadow-sm focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-focus"
            />
          </div>

          <div>
            <label htmlFor="totp" className="block text-sm font-medium text-neutral-700">
              {t("totpLabel")}
            </label>
            <input
              id="totp"
              name="totp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-neutral-900 shadow-sm focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-focus"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-xl bg-brand-primary px-4 py-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            {t("signInButton")}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-neutral-600">
          {t("noAccount")}{" "}
          <Link href={`/${locale}/register`} className="font-semibold text-brand-primary hover:text-brand-primary-hover">
            {t("createAccountLink")}
          </Link>
        </p>
      </div>
    </div>
  );
}
