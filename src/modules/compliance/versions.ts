import type { LegalBundle, LegalDocument } from "./types";

/** Include pack/key/locale: version 1 of two different documents is not the same consent. */
export function legalVersionId(document: LegalDocument): string {
  return `${document.pack}/${document.documentKey}/${document.locale}@${document.version}`;
}

/**
 * Resolve from the active bundle (DB first, visible draft fallback otherwise),
 * never from hard-coded version strings. Checkout validates an uncached bundle
 * before accepting consent; this projection alone is not acceptance evidence.
 * Known demo checkout explicitly prefixes these IDs with `demo:`.
 */
export function getCurrentLegalVersions(bundle: LegalBundle) {
  return {
    privacy: legalVersionId(bundle.documents.privacy),
    privacySimplified: legalVersionId(bundle.documents["privacy-simplified"]),
    terms: legalVersionId(bundle.documents.terms),
  };
}
