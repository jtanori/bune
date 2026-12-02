"use client";

import React, { useState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { useCookieConsent } from "@/providers/cookie-consent-provider";

export function CookiePreferencesModal() {
  const t = useTranslations("Consent");
  const { isPreferencesOpen, closePreferences, preferences, savePreferences } = useCookieConsent();
  const [analytics, setAnalytics] = useState(preferences.analytics);
  const [marketing, setMarketing] = useState(preferences.marketing);

  useEffect(() => {
    setAnalytics(preferences.analytics);
    setMarketing(preferences.marketing);
  }, [preferences]);

  if (!isPreferencesOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/50 p-4 backdrop-blur-xs" data-testid="cookie-modal">
      <div className="w-full max-w-lg rounded-xl border border-zinc-200 bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
          <h2 className="text-lg font-bold text-zinc-900">{t("modalTitle")}</h2>
          <button
            type="button"
            onClick={closePreferences}
            className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
          >
            ✕
          </button>
        </div>
        <p className="mt-3 text-xs text-zinc-600">{t("modalSubtitle")}</p>

        <div className="mt-5 space-y-4">
          <div className="flex items-start justify-between rounded-lg border border-zinc-200 bg-zinc-50 p-3">
            <div>
              <p className="text-sm font-semibold text-zinc-900">{t("essentialTitle")}</p>
              <p className="mt-0.5 text-xs text-zinc-500">{t("essentialDesc")}</p>
            </div>
            <span className="rounded bg-zinc-200 px-2 py-0.5 text-[10px] font-bold text-zinc-700">
              {t("alwaysActive")}
            </span>
          </div>

          <label className="flex cursor-pointer items-start justify-between rounded-lg border border-zinc-200 p-3 hover:bg-zinc-50">
            <div>
              <p className="text-sm font-semibold text-zinc-900">{t("analyticsTitle")}</p>
              <p className="mt-0.5 text-xs text-zinc-500">{t("analyticsDesc")}</p>
            </div>
            <input
              type="checkbox"
              checked={analytics}
              onChange={(e) => setAnalytics(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-zinc-300 text-zinc-900"
            />
          </label>

          <label className="flex cursor-pointer items-start justify-between rounded-lg border border-zinc-200 p-3 hover:bg-zinc-50">
            <div>
              <p className="text-sm font-semibold text-zinc-900">{t("marketingTitle")}</p>
              <p className="mt-0.5 text-xs text-zinc-500">{t("marketingDesc")}</p>
            </div>
            <input
              type="checkbox"
              checked={marketing}
              onChange={(e) => setMarketing(e.target.checked)}
              className="mt-1 h-4 w-4 rounded border-zinc-300 text-zinc-900"
            />
          </label>
        </div>

        <div className="mt-6 flex justify-end gap-3 border-t border-zinc-100 pt-4">
          <button
            type="button"
            onClick={() => savePreferences({ analytics, marketing })}
            className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            {t("savePreferences")}
          </button>
        </div>
      </div>
    </div>
  );
}
