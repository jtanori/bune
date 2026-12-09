import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { ErrorTemplate } from "@/components/surfaces/error-template";

export default async function NotFound() {
  // Nonce-based CSP (ISS-161): a prerendered 404 has no request nonce, so its
  // inline bootstrap script would be blocked. Reading request headers opts this
  // boundary into dynamic rendering and lets Next stamp the nonce.
  await headers();

  const t = await getTranslations("errors");
  const c = await getTranslations("common");

  return (
    <ErrorTemplate
      title={t("notFoundTitle")}
      description={t("notFoundBody")}
      actions={
        <Link href="/" className={buttonVariants({ variant: "outline" })}>
          {c("backToHome")}
        </Link>
      }
    />
  );
}
