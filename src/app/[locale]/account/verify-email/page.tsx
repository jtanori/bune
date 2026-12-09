import { getTranslations } from "next-intl/server";
import { confirmEmailVerificationAction } from "@/app/actions/privacy";
import { AuthTemplate } from "@/components/surfaces/auth-template";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { NativeHiddenInput } from "@/components/ui/hidden-input";

export const dynamic = "force-dynamic";

function errorKey(code: string | undefined): string | null {
  switch (code) {
    case "expired_token":
      return "verifyEmailExpired";
    case "email_taken":
      return "verifyEmailTaken";
    case "email_changed":
      return "verifyEmailChanged";
    case "invalid_token":
      return "verifyEmailInvalid";
    default:
      return code ? "verifyEmailInvalid" : null;
  }
}

export default async function VerifyEmailPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { locale } = await params;
  const { token, error } = await searchParams;
  const t = await getTranslations({ locale, namespace: "Account" });
  const key = errorKey(error);

  return (
    <AuthTemplate
      locale={locale}
      title={t("verifyEmailTitle")}
      description={t("verifyEmailDescription")}
    >
      {key && (
        <Alert tone="danger" live="assertive" data-testid="verify-email-error">
          {t(key)}
        </Alert>
      )}
      {token && !key ? (
        <form action={confirmEmailVerificationAction} className="flex flex-col gap-3">
          <NativeHiddenInput name="locale" value={locale} />
          <NativeHiddenInput name="token" value={token} />
          <Button type="submit" variant="primary" size="md">
            {t("verifyEmailButton")}
          </Button>
        </form>
      ) : (
        <p className="text-sm text-fg-muted">{t("verifyEmailHint")}</p>
      )}
    </AuthTemplate>
  );
}
