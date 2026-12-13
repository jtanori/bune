"use client";

import React, { useState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useCookieConsent } from "@/providers/cookie-consent-provider";

export function CookiePreferencesModal() {
  const t = useTranslations("Consent");
  const { isPreferencesOpen, closePreferences, preferences, savePreferences } = useCookieConsent();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [analytics, setAnalytics] = useState(preferences.analytics);
  const [marketing, setMarketing] = useState(preferences.marketing);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isPreferencesOpen) return;
    // Reopening after Escape or Close must discard uncommitted choices. Native
    // modal semantics keep focus and pointer activation inside the dialog.
    setAnalytics(preferences.analytics);
    setMarketing(preferences.marketing);
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      // Saving from the banner removes its trigger in the same commit.
      const target =
        trigger instanceof HTMLElement && trigger !== document.body && trigger.isConnected
          ? trigger
          : document.getElementById("footer-cookie-preferences");
      target?.focus();
    };
  }, [isPreferencesOpen, preferences]);

  if (!isPreferencesOpen) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="cookie-preferences-title"
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault();
        closePreferences();
      }}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-dialog-md overflow-y-auto rounded-overlay border border-border-subtle bg-surface-card p-4 text-fg-default shadow-overlay backdrop:bg-overlay-backdrop/50 sm:p-6"
      data-testid="cookie-modal"
    >
      <div className="flex items-center justify-between border-b border-border-subtle pb-4">
        <h2 id="cookie-preferences-title" className="text-lg font-bold text-fg-default">
          {t("modalTitle")}
        </h2>
        <Button size="sm" onClick={closePreferences} variant="ghost" aria-label={t("close")}>
          ✕
        </Button>
      </div>
      <p className="mt-3 text-xs text-fg-muted">{t("modalSubtitle")}</p>

      <div className="mt-5 space-y-4">
        <div className="flex items-start justify-between rounded-lg border border-border-subtle bg-surface-sunken p-3">
          <div>
            <p className="text-sm font-semibold text-fg-default">{t("essentialTitle")}</p>
            <p className="mt-0.5 text-xs text-fg-muted">{t("essentialDesc")}</p>
          </div>
          <span className="rounded bg-surface-selected px-2 py-0.5 text-3xs font-bold text-fg-default">
            {t("alwaysActive")}
          </span>
        </div>

        <label className="flex cursor-pointer items-start justify-between rounded-lg border border-border-subtle p-3 hover:bg-surface-hover">
          <div>
            <p className="text-sm font-semibold text-fg-default">{t("analyticsTitle")}</p>
            <p className="mt-0.5 text-xs text-fg-muted">{t("analyticsDesc")}</p>
          </div>
          <Checkbox
            checked={analytics}
            onChange={(e) => setAnalytics(e.target.checked)}
            className="mt-1"
          />
        </label>

        <label className="flex cursor-pointer items-start justify-between rounded-lg border border-border-subtle p-3 hover:bg-surface-hover">
          <div>
            <p className="text-sm font-semibold text-fg-default">{t("marketingTitle")}</p>
            <p className="mt-0.5 text-xs text-fg-muted">{t("marketingDesc")}</p>
          </div>
          <Checkbox
            checked={marketing}
            onChange={(e) => setMarketing(e.target.checked)}
            className="mt-1"
          />
        </label>
      </div>

      <div className="mt-6 flex justify-end gap-3 border-t border-border-subtle pt-4">
        <Button
          size="sm"
          onClick={() => savePreferences({ analytics, marketing })}
          className="text-xs font-semibold"
        >
          {t("savePreferences")}
        </Button>
      </div>
    </dialog>
  );
}
