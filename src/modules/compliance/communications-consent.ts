import "server-only";
import { readLegalBundle } from "./repository";
import { getCurrentLegalVersions } from "./versions";

/**
 * Privacy-version capture for the public communications forms (ISS-127 AC-11).
 *
 * Checkout resolves consent from an uncached bundle inside the transaction that
 * writes the order. The contact and newsletter forms cannot do that — a visitor
 * who is not buying anything must not be asked to wait for a legal read, and the
 * newsletter subscribe may happen before any legal seed exists — so the rule
 * here is narrower and stated explicitly:
 *
 * 1. Read the bundle for the request locale (same reader as checkout).
 * 2. If the database answered and the compliance report allows release, record
 *    the *live* version id (`base/privacy/en@3`).
 * 3. If it is a known demo deployment, record the same id with the `demo:`
 *    prefix checkout uses, so a demo acceptance can never be mistaken for a
 *    live one.
 * 4. If the bundle is a draft fallback (`databaseAvailable === false`), the
 *    version is still recorded with the `draft:` prefix. Refusing the form here
 *    would make the contact page unusable during exactly the outage when a
 *    visitor most needs it; the prefix keeps the record honest, and
 *    `NEWSLETTER/ CONTACT` rows carrying `draft:` are visible as such in the
 *    admin audit.
 *
 * A caller may always pass an already-resolved version (the checkout page does),
 * in which case this module is not consulted.
 */

export interface CommunicationsConsent {
  /** Version id stored on the row: live, `demo:` or `draft:` prefixed. */
  version: string;
  /** Locale the version belongs to. */
  locale: string;
  /** True when the bundle came from the database. */
  databaseAvailable: boolean;
  /** True when the acceptance may be treated as live consent. */
  releaseGrade: boolean;
}

export async function resolveCommunicationsConsent(locale: string): Promise<CommunicationsConsent> {
  const bundle = await readLegalBundle(locale);
  const versions = getCurrentLegalVersions(bundle);
  if (!bundle.databaseAvailable) {
    return {
      version: `draft:${versions.privacy}`.slice(0, 255),
      locale: bundle.locale,
      databaseAvailable: false,
      releaseGrade: false,
    };
  }
  const prefix = bundle.mode === "demo" ? "demo:" : "";
  return {
    version: `${prefix}${versions.privacy}`.slice(0, 255),
    locale: bundle.locale,
    databaseAvailable: true,
    releaseGrade: bundle.mode === "live",
  };
}

/**
 * Absolute privacy-notice path for the visitor-facing consents. The locale is
 * part of the route, so the link always lands on the document the version was
 * recorded from.
 */
export function privacyNoticePath(locale: string): string {
  return `/${locale}/privacy`;
}

/** Terms path, for the contact/newsletter consent copy that mentions both. */
export function termsPath(locale: string): string {
  return `/${locale}/terms`;
}
