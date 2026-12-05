/**
 * Merchant-facing software disclaimer shown by the first-run setup wizard
 * (ISS-131). This is OUR disclaimer about responsibility for the software —
 * it is deliberately **not** merchant legal copy, and it must never be
 * rendered as, substituted for, or published into a legal document.
 *
 * Bump `LEGAL_DISCLAIMER.version` whenever the wording changes: the setup
 * wizard records the accepted version as an audit row, so a stale acceptance
 * is visible instead of implied.
 */
export const LEGAL_DISCLAIMER = {
  version: "1.0.0",
  title: "Before you go live",
  points: [
    "This software supplies the mechanism for terms, privacy and checkout consent. It does not review, draft or certify your legal documents.",
    "You are responsible for the content of every document you publish, for your jurisdiction's requirements, and for how you run your business.",
    "The starter documents are clearly marked drafts. Publishing them unchanged is possible and is recorded, but the draft notice stays visible on the storefront.",
    "We accept no liability for losses arising from legal content, storefront configuration, or business decisions made with this software.",
    "Nothing in this setup is legal advice. Consult a qualified professional for your own compliance.",
  ],
} as const;

export type LegalDisclaimer = typeof LEGAL_DISCLAIMER;
