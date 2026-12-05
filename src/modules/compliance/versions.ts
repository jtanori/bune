import type { LegalBundle, LegalDocument } from "./types";

/** Include pack/key/locale: version 1 of two different documents is not the same consent. */
export function legalVersionId(document: LegalDocument): string {
  return `${document.pack}/${document.documentKey}/${document.locale}@${document.version}`;
}

/**
 * Resolve from the active bundle (DB first, visible draft fallback otherwise),
 * never from hard-coded version strings. ISS-126 must require published/legal
 * readiness before accepting consent; a fallback ID is not proof of consent.
 */
export function getCurrentLegalVersions(bundle: LegalBundle) {
  return {
    privacy: legalVersionId(bundle.documents.privacy),
    privacySimplified: legalVersionId(bundle.documents["privacy-simplified"]),
    terms: legalVersionId(bundle.documents.terms),
  };
}
