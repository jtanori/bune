"use client";

import React, { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { featureFlags } from "@/config/features";
import {
  subscribeNewsletterAction,
  type NewsletterSubscribeResult,
} from "@/app/actions/newsletter";
import { ConsentCheckbox, ConsentPrivacySentence } from "@/components/ui/consent-checkbox";

/**
 * Footer newsletter signup (ISS-114, Phase 2).
 *
 * Submits to `subscribeNewsletterAction` (server action → `newsletter_subscribers`
 * with case-insensitive dedupe + honeypot). Respects the
 * `featureFlags.enableNewsletter` flag (SEO-AC-05) and renders
 * subscribed / duplicate / invalid / error states from i18n copy (en + es-MX).
 */
export function NewsletterSection() {
  const t = useTranslations("Home");
  const locale = useLocale();
  const [result, setResult] = useState<NewsletterSubscribeResult | null>(null);
  const [pending, startTransition] = useTransition();

  if (!featureFlags.enableNewsletter) return null;

  // `resubscribed` is an explicit opt-back-in over a previous unsubscribe, so it
  // gets the welcome copy rather than the "already on the list" one.
  const isSuccess = result?.status === "subscribed" || result?.status === "resubscribed";
  const isDuplicate = result?.status === "duplicate";
  const consentRequired = result?.status === "consent_required";
  const isError =
    result?.status === "invalid" ||
    result?.status === "error" ||
    result?.status === "rate_limited";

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
              const form = event.currentTarget;
              const formData = new FormData(form);
              startTransition(async () => {
                setResult(await subscribeNewsletterAction(formData, locale));
              });
            }}
            className="mx-auto mt-6 max-w-md space-y-3"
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
            <div className="flex gap-2">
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
            </div>
            {/* Explicit consent (ISS-127 AC-05): the server rejects a signup
                without it, and the privacy version accepted is stored on the
                row. The link is a sibling of the label text, never inside it. */}
            <ConsentCheckbox
              id="newsletter-consent"
              testId="newsletter-consent"
              disabled={pending}
              error={consentRequired ? t("newsletterConsentRequired") : null}
              className="text-left"
            >
              <ConsentPrivacySentence
                locale={locale}
                before={t("newsletterConsentBefore")}
                linkLabel={t("newsletterConsentLink")}
                after={t("newsletterConsentAfter")}
              />
            </ConsentCheckbox>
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
