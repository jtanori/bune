"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useCookieConsent } from "@/providers/cookie-consent-provider";

/** The legal document stays server-rendered; only this control needs a client hook. */
export function CookiePreferencesButton({ footerLabel }: { footerLabel?: string }) {
  const t = useTranslations("Pages");
  const { openPreferences } = useCookieConsent();
  return (
    <Button
      id={footerLabel ? "footer-cookie-preferences" : undefined}
      onClick={openPreferences}
      variant={footerLabel ? "link" : "primary"}
      className={
        footerLabel
          ? "h-auto whitespace-normal px-0 py-1 text-2xs font-semibold text-fg-inverse no-underline hover:text-fg-inverse hover:underline active:text-fg-inverse active:underline focus-visible:ring-fg-inverse focus-visible:ring-offset-surface-inverse"
          : "text-xs font-semibold"
      }
    >
      {footerLabel ?? t("cookiesOpenModal")}
    </Button>
  );
}
