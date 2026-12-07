import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { ErrorTemplate } from "@/components/surfaces/error-template";

export default function NotFound() {
  const t = useTranslations("errors");
  const c = useTranslations("common");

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
