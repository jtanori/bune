"use client";

import { useTranslations } from "next-intl";
import { useCookieConsent } from "@/providers/cookie-consent-provider";

/** The legal document stays server-rendered; only this control needs a client hook. */
export function CookiePreferencesButton() {
  const t = useTranslations("Pages");
  const { openPreferences } = useCookieConsent();
  return (
    <button
      type="button"
      onClick={openPreferences}
      className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
    >
      {t("cookiesOpenModal")}
    </button>
  );
}
