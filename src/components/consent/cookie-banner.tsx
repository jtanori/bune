"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { useCookieConsent } from "@/providers/cookie-consent-provider";
import { storeConfig } from "@/config/store.config";

export function CookieBanner() {
  const t = useTranslations("Consent");
  const { isBannerVisible, acceptAll, acceptEssential, openPreferences } = useCookieConsent();

  if (!storeConfig.features.enableCookieBanner || !isBannerVisible) {
    return null;
  }

  return (
    <div
      data-testid="cookie-banner"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-zinc-200 bg-white/95 p-4 shadow-2xl backdrop-blur-md sm:px-6 lg:px-8"
    >
      <div className="mx-auto flex max-w-page flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="max-w-2xl">
          <h3 className="text-sm font-bold text-zinc-900">{t("bannerTitle")}</h3>
          <p className="mt-1 text-xs leading-relaxed text-zinc-600">{t("bannerBody")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={openPreferences}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            {t("managePreferences")}
          </button>
          <button
            type="button"
            onClick={acceptEssential}
            className="rounded-md border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
          >
            {t("essentialOnly")}
          </button>
          <button
            type="button"
            onClick={acceptAll}
            data-testid="cookie-accept-all"
            className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-zinc-800"
          >
            {t("acceptAll")}
          </button>
        </div>
      </div>
    </div>
  );
}
