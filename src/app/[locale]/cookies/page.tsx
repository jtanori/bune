"use client";

import { useTranslations } from "next-intl";
import { LegalPageLayout } from "@/components/sections/legal-page-layout";
import { useCookieConsent } from "@/providers/cookie-consent-provider";

export default function CookiesPage() {
  const t = useTranslations("Pages");
  const { openPreferences } = useCookieConsent();

  return (
    <LegalPageLayout
      title={t("cookiesTitle")}
      subtitle={t("cookiesSubtitle")}
      lastUpdatedLabel={t("lastUpdated")}
      onThisPageLabel={t("onThisPage")}
      sections={[
        { id: "cookies-1", title: t("cookiesSection1Title"), body: t("cookiesSection1Body") },
        { id: "cookies-2", title: t("cookiesSection2Title"), body: t("cookiesSection2Body") },
      ]}
    >
      <div className="pt-4">
        <button
          type="button"
          onClick={openPreferences}
          className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
        >
          {t("cookiesOpenModal")}
        </button>
      </div>
    </LegalPageLayout>
  );
}
