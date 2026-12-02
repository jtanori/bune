import { getTranslations } from "next-intl/server";
import { LegalPageLayout } from "@/components/sections/legal-page-layout";

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Pages" });

  return (
    <LegalPageLayout
      title={t("privacyTitle")}
      subtitle={t("privacySubtitle")}
      lastUpdatedLabel={t("lastUpdated")}
      onThisPageLabel={t("onThisPage")}
      sections={[
        { id: "privacy-1", title: t("privacySection1Title"), body: t("privacySection1Body") },
        { id: "privacy-2", title: t("privacySection2Title"), body: t("privacySection2Body") },
        { id: "privacy-3", title: t("privacySection3Title"), body: t("privacySection3Body") },
      ]}
    />
  );
}
