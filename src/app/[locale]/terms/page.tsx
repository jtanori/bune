import { getTranslations } from "next-intl/server";
import { LegalPageLayout } from "@/components/sections/legal-page-layout";
import { CommerceScreen } from "@/themes/screen-registry";
import { toInstitutionalScreenProps } from "@/themes/screen-props";

export default async function TermsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Pages" });

  const content = (
    <LegalPageLayout
      title={t("termsTitle")}
      subtitle={t("termsSubtitle")}
      lastUpdatedLabel={t("lastUpdated")}
      onThisPageLabel={t("onThisPage")}
      sections={[
        { id: "terms-1", title: t("termsSection1Title"), body: t("termsSection1Body") },
        { id: "terms-2", title: t("termsSection2Title"), body: t("termsSection2Body") },
        { id: "terms-3", title: t("termsSection3Title"), body: t("termsSection3Body") },
      ]}
    />
  );

  return (
    <CommerceScreen
      name="TermsScreen"
      props={toInstitutionalScreenProps({
        locale,
        title: t("termsTitle"),
        description: t("termsSubtitle"),
      })}
      fallback={content}
    />
  );
}
