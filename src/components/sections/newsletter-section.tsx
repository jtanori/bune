"use client";

import React, { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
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
    result?.status === "invalid" || result?.status === "error" || result?.status === "rate_limited";

  return (
    <section
      data-testid="newsletter-section"
      className="mx-auto mb-6 max-w-page px-4 sm:px-8 lg:px-16 xl:px-20"
    >
      <div className="grid items-center gap-5 rounded-lg bg-surface-selected p-5 sm:px-6 lg:grid-cols-2 lg:px-8">
        <div className="flex items-center gap-4">
          <svg
            aria-hidden="true"
            viewBox="0 0 40 40"
            className="h-10 w-10 shrink-0 text-brand-accent"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.4}
            strokeLinejoin="round"
          >
            <path d="M3 17 37 4 26 36l-7-10-6 6V21zm10 4L37 4 19 26" />
          </svg>
          <div>
            <h2 className="text-lg font-bold tracking-tight text-fg-default">
              {t("newsletterTitle")}
            </h2>
            <p className="mt-1 text-xs text-fg-muted">{t("newsletterSubtitle")}</p>
          </div>
        </div>
        <div>
          {isSuccess || isDuplicate ? (
            <p
              role="status"
              className={`text-sm font-semibold ${
                isSuccess ? "text-status-success-fg" : "text-fg-default"
              }`}
            >
              {isSuccess ? t("newsletterSuccess") : t("newsletterDuplicate")}
            </p>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (pending) return;
                const form = event.currentTarget;
                const formData = new FormData(form);
                startTransition(async () => {
                  setResult(await subscribeNewsletterAction(formData, locale));
                });
              }}
              className="space-y-2"
            >
              {/* Honeypot: visually hidden, off-screen, skipped by assistive tech.
                Bots that fill it get a silent drop server-side (SEO-AC-04). */}
              <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
                <label htmlFor="newsletter-website">Website</label>
                <Input
                  id="newsletter-website"
                  type="text"
                  name="website"
                  tabIndex={-1}
                  autoComplete="off"
                  defaultValue=""
                />
              </div>
              <NativeHiddenInput name="source" value="footer" />
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
                <Input
                  type="email"
                  name="email"
                  data-testid="newsletter-email-input"
                  required
                  disabled={pending}
                  placeholder={t("newsletterPlaceholder")}
                  aria-label={t("newsletterPlaceholder")}
                  aria-invalid={isError}
                  className="min-w-0 sm:flex-[1_1_10rem]"
                />
                <Button
                  type="submit"
                  variant="accent"
                  data-testid="newsletter-submit"
                  loading={pending}
                  className="font-semibold"
                >
                  {pending ? t("newsletterPending") : t("newsletterButton")}
                </Button>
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
                  controlId="newsletter-consent"
                  locale={locale}
                  before={t("newsletterConsentBefore")}
                  linkLabel={t("newsletterConsentLink")}
                  after={t("newsletterConsentAfter")}
                />
              </ConsentCheckbox>
            </form>
          )}

          {isError && (
            <p role="alert" className="mt-3 text-sm font-medium text-status-error-fg">
              {result?.status === "invalid" ? t("newsletterInvalid") : t("newsletterError")}
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
