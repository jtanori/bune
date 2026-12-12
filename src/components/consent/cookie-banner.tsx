"use client";

import React from "react";
import { useTranslations } from "next-intl";
import { useCookieConsent } from "@/providers/cookie-consent-provider";
import { Button } from "@/components/ui/button";
import { featureFlags } from "@/config/features";

export function CookieBanner() {
  const t = useTranslations("Consent");
  const { isBannerVisible, acceptAll, acceptEssential, openPreferences } = useCookieConsent();

  if (!featureFlags.enableCookieBanner || !isBannerVisible) {
    return null;
  }

  return (
    <div
      role="region"
      aria-labelledby="cookie-banner-title"
      data-testid="cookie-banner"
      className="fixed bottom-0 inset-x-0 z-sticky max-h-[70dvh] overflow-y-auto border-t border-border-subtle bg-surface-card/95 p-4 shadow-overlay backdrop-blur-md sm:px-8 lg:px-16 xl:px-20"
    >
      <div className="mx-auto flex max-w-page flex-col items-start justify-between gap-4 md:flex-row md:items-center">
        <div className="max-w-2xl">
          <h2 id="cookie-banner-title" className="text-sm font-bold text-fg-default">
            {t("bannerTitle")}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-fg-muted">{t("bannerBody")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            onClick={openPreferences}
            variant="outline"
            className="bg-surface-card text-xs font-semibold"
          >
            {t("managePreferences")}
          </Button>
          <Button
            size="sm"
            onClick={acceptEssential}
            variant="outline"
            className="bg-surface-card text-xs font-semibold"
          >
            {t("essentialOnly")}
          </Button>
          <Button
            size="sm"
            onClick={acceptAll}
            data-testid="cookie-accept-all"
            className="text-xs font-semibold shadow-sm"
          >
            {t("acceptAll")}
          </Button>
        </div>
      </div>
    </div>
  );
}
