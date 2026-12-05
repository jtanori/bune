import React from "react";
import Link from "next/link";

/** Reusable collection-point UI. Unchecked, required, no client-authored versions.
 * Links are outside labels: reading a policy must never toggle acceptance.
 * Use a distinct idPrefix when mounting several controls on the same page. */
export function LegalConsent({
  locale,
  termsLabel,
  privacyLabel,
  termsLinkLabel = termsLabel,
  privacyLinkLabel = privacyLabel,
  demoNotice,
  idPrefix = "checkout-legal",
}: {
  locale: string;
  termsLabel: string;
  privacyLabel: string;
  termsLinkLabel?: string;
  privacyLinkLabel?: string;
  demoNotice?: string;
  idPrefix?: string;
}) {
  return (
    <fieldset
      data-testid="checkout-legal-consent"
      className="space-y-3 rounded-lg border border-zinc-200 p-4 text-sm"
    >
      {demoNotice && <p className="text-amber-800">{demoNotice}</p>}
      <div>
        <div className="flex items-start gap-2">
          <input
            id={`${idPrefix}-terms`}
            className="mt-1"
            type="checkbox"
            name="acceptTerms"
            required
            aria-describedby={`${idPrefix}-terms-link`}
          />
          <label htmlFor={`${idPrefix}-terms`}>{termsLabel}</label>
        </div>
        <Link
          id={`${idPrefix}-terms-link`}
          href={`/${locale}/terms`}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-6 underline"
        >
          {termsLinkLabel}
        </Link>
      </div>
      <div>
        <div className="flex items-start gap-2">
          <input
            id={`${idPrefix}-privacy`}
            className="mt-1"
            type="checkbox"
            name="acceptPrivacy"
            required
            aria-describedby={`${idPrefix}-privacy-link`}
          />
          <label htmlFor={`${idPrefix}-privacy`}>{privacyLabel}</label>
        </div>
        <Link
          id={`${idPrefix}-privacy-link`}
          href={`/${locale}/privacy`}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-6 underline"
        >
          {privacyLinkLabel}
        </Link>
      </div>
    </fieldset>
  );
}
