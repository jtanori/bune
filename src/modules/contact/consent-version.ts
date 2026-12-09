/**
 * The consent version recorded on a contact message when the caller does not
 * resolve one from the legal bundle.
 *
 * Why a constant and not the legal bundle id: the contact page can be reached
 * before any legal document is seeded, and the seed script (`seed-legal.ts`)
 * owns the live ids. Rather than making the form depend on a database read it
 * cannot guarantee, the contact flow records **which notice the visitor was
 * shown** — the storefront privacy document, resolved by the page — as a
 * stable, greppable value. `modules/compliance/communications-consent.ts`
 * supplies the precise `base/privacy/<locale>@<n>` id when it can.
 *
 * The value is deliberately not a plausible-looking version number: an
 * `unknown` acceptance must never be mistaken for a specific document.
 */
export const CONTACT_CONSENT_VERSION = "contact-form-v1";
