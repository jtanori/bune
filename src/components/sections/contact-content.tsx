"use client";

import React, { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { submitContactFormAction, type ContactFormResult } from "@/app/actions/contact";
import { brandConfig } from "@/config/brand";
import { ConsentCheckbox, ConsentPrivacySentence } from "@/components/ui/consent-checkbox";

/**
 * Storefront contact form (ISS-167).
 *
 * The visible outcome always matches what actually happened to the message:
 * `sent`, `stored` (saved, notification failed), `limited` (rate limit), or a
 * real failure. The previous version rendered only `contact-success`.
 *
 * The `website` input is the honeypot. It is hidden from sighted users AND from
 * assistive technology (`tabIndex={-1}`, `autoComplete="off"`, `aria-hidden`),
 * because a hidden field with a label is an accessibility trap — a screen reader
 * user must never be able to "fill in the wrong field" and silently lose a
 * message.
 */
export function ContactContent() {
  const t = useTranslations("Pages");
  const locale = useLocale();
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<ContactFormResult | null>(null);

  const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const formData = new FormData(form);
    startTransition(async () => {
      // The locale travels with the submission so the server records the
      // privacy version for the language the visitor actually read.
      const res = await submitContactFormAction(formData, locale);
      setResult(res);
      if (res.status === "sent" || res.status === "stored") {
        form.reset();
      }
    });
  };

  const sent = result?.status === "sent";
  const storedOnly = result?.status === "stored";
  const limited = result?.status === "limited";
  const unavailable = result?.status === "unavailable";
  // A consent refusal keeps the form (and everything typed) on screen; only the
  // accepted states replace it.
  const showForm = !sent && !storedOnly && !limited;

  const banner = sent
    ? { tone: "emerald", title: null, body: t("contactSuccess"), testId: "contact-success" }
    : storedOnly
      ? {
          tone: "amber",
          title: t("contactStoredTitle"),
          body: t("contactStoredBody"),
          testId: "contact-stored",
        }
      : limited
        ? {
            tone: "amber",
            title: t("contactRateLimitedTitle"),
            body: t("contactRateLimitedBody"),
            testId: "contact-rate-limited",
          }
        : null;

  return (
    <div className="mx-auto max-w-5xl bg-surface-page px-4 py-16 sm:px-6 lg:px-8">
      <h1 className="text-3xl font-extrabold text-fg-default">{t("contactTitle")}</h1>
      <p className="mt-2 text-base text-fg-muted">{t("contactSubtitle")}</p>

      <div className="mt-10 grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="lg:col-span-7">
          {banner && (
            <div
              data-testid={banner.testId}
              role="status"
              aria-live="polite"
              className={
                banner.tone === "emerald"
                  ? "rounded-xl border border-status-success-border bg-status-success-bg p-6 text-sm font-semibold text-status-success-fg"
                  : "rounded-xl border border-status-warning-border bg-status-warning-bg p-6 text-sm font-semibold text-status-warning-fg"
              }
            >
              {banner.title && <p className="mb-1 font-bold">{banner.title}</p>}
              <p className="font-normal">{banner.body}</p>
            </div>
          )}

          {unavailable && (
            <div
              data-testid="contact-error"
              role="alert"
              className="mb-4 rounded-xl border border-status-error-border bg-status-error-bg p-6 text-sm text-status-error-fg"
            >
              <p className="font-bold">{t("contactErrorTitle")}</p>
              <p className="mt-1">{t("contactErrorBody", { email: brandConfig.email })}</p>
            </div>
          )}

          {showForm && (
            <form
              onSubmit={handleSubmit}
              className="space-y-4 rounded-xl border border-border-subtle bg-surface-card p-6 shadow-xs"
              data-testid="contact-form"
            >
              {result?.status === "invalid" && (
                <p
                  data-testid="contact-invalid"
                  role="alert"
                  className="text-xs font-semibold text-status-error-fg"
                >
                  {t("contactInvalidBody")}
                </p>
              )}

              {/* Honeypot: invisible to people and to assistive technology. */}
              <div aria-hidden="true" className="hidden">
                <label htmlFor="contact-website">{t("contactHoneypotLabel")}</label>
                <input
                  id="contact-website"
                  name="website"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  data-testid="contact-honeypot"
                />
              </div>

              <div>
                <label htmlFor="contact-name" className="block text-xs font-bold text-fg-default">
                  {t("contactName")}
                </label>
                <input
                  id="contact-name"
                  name="name"
                  required
                  aria-describedby={result?.status === "invalid" ? "contact-invalid" : undefined}
                  className="mt-1 w-full rounded-md border border-border-default bg-surface-card px-3 py-2 text-sm text-fg-default"
                />
              </div>
              <div>
                <label htmlFor="contact-email" className="block text-xs font-bold text-fg-default">
                  {t("contactEmail")}
                </label>
                <input
                  id="contact-email"
                  name="email"
                  type="email"
                  required
                  className="mt-1 w-full rounded-md border border-border-default bg-surface-card px-3 py-2 text-sm text-fg-default"
                />
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="contact-subject"
                    className="block text-xs font-bold text-fg-default"
                  >
                    {t("contactSubject")}
                  </label>
                  <input
                    id="contact-subject"
                    name="subject"
                    required
                    className="mt-1 w-full rounded-md border border-border-default bg-surface-card px-3 py-2 text-sm text-fg-default"
                  />
                </div>
                <div>
                  <label
                    htmlFor="contact-order"
                    className="block text-xs font-bold text-fg-default"
                  >
                    {t("contactOrderNumber")}
                  </label>
                  <input
                    id="contact-order"
                    name="orderNumber"
                    className="mt-1 w-full rounded-md border border-border-default bg-surface-card px-3 py-2 text-sm text-fg-default"
                  />
                </div>
              </div>
              <div>
                <label
                  htmlFor="contact-message"
                  className="block text-xs font-bold text-fg-default"
                >
                  {t("contactMessage")}
                </label>
                <textarea
                  id="contact-message"
                  name="message"
                  rows={4}
                  required
                  className="mt-1 w-full rounded-md border border-border-default bg-surface-card px-3 py-2 text-sm text-fg-default"
                />
              </div>
              <ConsentCheckbox
                id="contact-consent"
                error={result?.status === "consent_required" ? t("contactConsentRequired") : null}
                testId="contact-consent"
                disabled={isPending}
              >
                <ConsentPrivacySentence
                  controlId="contact-consent"
                  locale={locale}
                  before={t("contactConsentBefore")}
                  linkLabel={t("contactConsentLink")}
                  after={t("contactConsentAfter")}
                />
              </ConsentCheckbox>
              <button
                type="submit"
                disabled={isPending}
                className="w-full rounded-md bg-brand-primary px-5 py-2.5 text-sm font-semibold text-brand-primary-fg hover:bg-brand-primary-hover disabled:opacity-60"
              >
                {t("contactSubmit")}
              </button>
              <p className="text-xs text-fg-muted">{t("contactPrivacyNote")}</p>
            </form>
          )}
        </div>

        <div className="lg:col-span-5">
          <div className="rounded-xl border border-border-subtle bg-surface-muted p-6 space-y-4">
            <h2 className="text-base font-bold text-fg-default">{t("contactInfoTitle")}</h2>
            <p className="text-sm text-fg-muted">{brandConfig.email}</p>
            <p className="text-sm text-fg-muted">{brandConfig.phone}</p>
            <p className="text-sm text-fg-muted">{brandConfig.address}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
