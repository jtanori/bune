import { getTranslations } from "next-intl/server";
import { LegalPageLayout } from "@/components/sections/legal-page-layout";

export default async function ShippingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "Pages" });

  return (
    <LegalPageLayout
      title={t("shippingTitle")}
      subtitle={t("shippingSubtitle")}
      lastUpdatedLabel={t("lastUpdated")}
      onThisPageLabel={t("onThisPage")}
      sections={[
        { id: "ship-1", title: t("shippingSection1Title"), body: t("shippingSection1Body") },
        { id: "ship-2", title: t("shippingSection2Title"), body: t("shippingSection2Body") },
        { id: "ship-3", title: t("shippingSection3Title"), body: t("shippingSection3Body") },
      ]}
    />
  );
}
