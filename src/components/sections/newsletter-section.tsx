"use client";

import React, { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { storeConfig } from "@/config/store.config";
import {
  subscribeNewsletterAction,
  type NewsletterSubscribeResult,
} from "@/app/actions/newsletter";

/**
 * Footer newsletter signup (ISS-114, Phase 2).
 *
 * Submits to `subscribeNewsletterAction` (server action → `newsletter_subscribers`
 * with case-insensitive dedupe + honeypot). Respects the
 * `storeConfig.features.enableNewsletter` flag (SEO-AC-05) and renders
 * subscribed / duplicate / invalid / error states from i18n copy (en + es-MX).
 */
export function NewsletterSection() {
  const t = useTranslations("Home");
  const [result, setResult] = useState<NewsletterSubscribeResult | null>(null);
  const [pending, startTransition] = useTransition();

  if (!storeConfig.features.enableNewsletter) return null;

  const isSuccess = result?.status === "subscribed";
  const isDuplicate = result?.status === "duplicate";
  const isError = result?.status === "invalid" || result?.status === "error";

  return (
    <section
      data-testid="newsletter-section"
      className="border-t border-zinc-200 bg-zinc-50 py-16"
    >
      <div className="mx-auto max-w-4xl px-4 text-center sm:px-6 lg:px-8">
        <h2 className="text-2xl font-bold text-zinc-900">{t("newsletterTitle")}</h2>
        <p className="mt-2 text-sm text-zinc-600">{t("newsletterSubtitle")}</p>

        {isSuccess || isDuplicate ? (
          <p
            role="status"
            className={`mt-6 text-sm font-semibold ${
              isSuccess ? "text-emerald-700" : "text-zinc-700"
            }`}
          >
            {isSuccess ? t("newsletterSuccess") : t("newsletterDuplicate")}
          </p>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const formData = new FormData(event.currentTarget);
              startTransition(async () => {
                setResult(await subscribeNewsletterAction(formData));
              });
            }}
            className="mx-auto mt-6 flex max-w-md gap-2"
          >
            {/* Honeypot: visually hidden, off-screen, skipped by assistive tech.
                Bots that fill it get a silent drop server-side (SEO-AC-04). */}
            <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
              <label htmlFor="newsletter-website">Website</label>
              <input
                id="newsletter-website"
                type="text"
                name="website"
                tabIndex={-1}
                autoComplete="off"
                defaultValue=""
              />
            </div>
            <input type="hidden" name="source" value="footer" />
            <input
              type="email"
              name="email"
              data-testid="newsletter-email-input"
              required
              disabled={pending}
              placeholder={t("newsletterPlaceholder")}
              aria-label={t("newsletterPlaceholder")}
              aria-invalid={isError}
              className="flex-1 rounded-md border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none disabled:opacity-60"
            />
            <button
              type="submit"
              data-testid="newsletter-submit"
              disabled={pending}
              className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-semibold text-white hover:bg-zinc-800 disabled:opacity-60"
            >
              {pending ? t("newsletterPending") : t("newsletterButton")}
            </button>
          </form>
        )}

        {isError && (
          <p role="alert" className="mt-3 text-sm font-medium text-red-700">
            {result?.status === "invalid" ? t("newsletterInvalid") : t("newsletterError")}
          </p>
        )}
      </div>
    </section>
  );
}
