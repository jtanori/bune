import React from "react";
import Link from "next/link";

/** Reusable collection-point UI. Unchecked, required, no client-authored versions.
 * Server acceptance validation is mandatory even when a theme replaces this UI. */
export function LegalConsent({
  locale,
  termsLabel,
  privacyLabel,
  demoNotice,
}: {
  locale: string;
  termsLabel: string;
  privacyLabel: string;
  demoNotice?: string;
}) {
  return (
    <fieldset
      data-testid="checkout-legal-consent"
      className="space-y-3 rounded-lg border border-zinc-200 p-4 text-sm"
    >
      {demoNotice && <p className="text-amber-800">{demoNotice}</p>}
      <label className="flex items-start gap-2">
        <input className="mt-1" type="checkbox" name="acceptTerms" required />
        <Link
          href={`/${locale}/terms`}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {termsLabel}
        </Link>
      </label>
      <label className="flex items-start gap-2">
        <input className="mt-1" type="checkbox" name="acceptPrivacy" required />
        <Link
          href={`/${locale}/privacy`}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {privacyLabel}
        </Link>
      </label>
    </fieldset>
  );
}
