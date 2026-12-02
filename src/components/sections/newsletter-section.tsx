"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { storeConfig } from "@/config/store.config";

export function NewsletterSection() {
  const t = useTranslations("Home");
  const [submitted, setSubmitted] = useState(false);

  if (!storeConfig.features.enableNewsletter) return null;

  return (
    <section className="border-t border-zinc-200 bg-zinc-50 py-16">
      <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
        <h2 className="text-2xl font-bold text-zinc-900">{t("newsletterTitle")}</h2>
        <p className="mt-2 text-sm text-zinc-600">{t("newsletterSubtitle")}</p>
        {submitted ? (
          <p className="mt-6 text-sm font-semibold text-emerald-700">{t("newsletterSuccess")}</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSubmitted(true);
            }}
            className="mx-auto mt-6 flex max-w-md gap-2"
          >
            <input
              type="email"
              required
              placeholder={t("newsletterPlaceholder")}
              className="flex-1 rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none"
            />
            <button
              type="submit"
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800"
            >
              {t("newsletterButton")}
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
