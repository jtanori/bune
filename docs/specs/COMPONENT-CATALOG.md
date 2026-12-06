<!-- GENERATED FILE — do not edit. Run `npm run catalog:build`. Source: src/components/ui/manifest.ts -->

# Component Catalog

Manifest version: `1.0.0`.

This is the inventory of record. Before creating UI, search here by role and by synonym.
If an entry covers the role, reuse or extend it; do not add a second component for the same
role and layer. Full rules: `docs/specs/DESIGN-SYSTEM-SPEC.md` §4.10 and
`docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`.

> Status: `stable` = use it; `beta` = use with care and expect a migration; `deprecated` = do not add new uses (see `replacedBy`).

## Atoms

| Component | Status | Purpose | Use when | Do not use when | Owner surface | Tokens | A11y | File |
|---|---|---|---|---|---|---|---|---|
| **BrandLogo** | stable | Brand mark and wordmark link. | Header, footer, auth, and legal shells. | Favicon or OG image generation. | global | migration pending | link name; decorative image alt | `src/components/layout/brand-logo.tsx` |

## Molecules

| Component | Status | Purpose | Use when | Do not use when | Owner surface | Tokens | A11y | File |
|---|---|---|---|---|---|---|---|---|
| **AccountPopover** | stable | Account menu trigger and identity links. | Account navigation in the storefront header. | Generic dropdown/menu; use a headless menu primitive when one exists. | account, global | migration pending | button semantics; focus review pending | `src/components/account/account-popover.tsx` |
| **CookiePreferencesButton** | stable | Reopens cookie preferences from a page or footer. | Footer and legal pages. | The banner itself. | global, legal | migration pending | button semantics | `src/components/consent/cookie-preferences-button.tsx` |
| **CustomerSessionActions** | stable | Reschedule and cancel actions for a booked consultation. | Customer account session rows. | Admin booking controls; those have different authorization. | account, booking | migration pending | button semantics; confirmation flow review pending | `src/components/booking/customer-session-actions.tsx` |
| **LegalActionForm** | stable | Publish/review action form for a legal document. | Admin legal workflow actions. | Customer consent; use LegalConsent. | admin-legal | migration pending | button semantics; confirmation review pending | `src/components/compliance/legal-action-form.tsx` |
| **LegalConsent** | stable | Unchecked required terms/privacy controls with policy links outside labels. | Checkout and any screen that creates an order. | Marketing consent or cookie consent; those are separate. | checkout | migration pending | aria-describedby; links outside label; reading must not toggle | `src/components/consent/legal-consent.tsx` |

## Organisms

| Component | Status | Purpose | Use when | Do not use when | Owner surface | Tokens | A11y | File |
|---|---|---|---|---|---|---|---|---|
| **BookingSlotPicker** | stable | Consultation availability grid and selection. | Booking product detail pages. | Admin availability editing; that is a different surface. | pdp, booking | migration pending | grid keyboard review pending; timezone label pending | `src/components/pdp/booking-slot-picker.tsx` |
| **BrandStory** | stable | Brand story section. | Landing BrandStory slot. | Institutional legal pages. | landing | migration pending | heading order review pending | `src/components/sections/brand-story.tsx` |
| **CartDrawer** | stable | Sliding cart with lines, totals, free-shipping progress, and checkout CTA. | Storefront cart overlay. | Checkout summary; checkout owns its own totals/consent regions. | cart | migration pending | dialog review pending; focus trap pending | `src/components/cart/CartDrawer.tsx` |
| **ContactContent** | stable | Contact page content and form. | Contact route. | Newsletter signup. | contact | migration pending | form labels pending | `src/components/sections/contact-content.tsx` |
| **CookieBanner** | stable | Cookie consent banner with accept/reject/preferences. | Global storefront shell. | Inside a modal or a theme override. | global | migration pending | dialog/region review pending; keyboard review pending | `src/components/consent/cookie-banner.tsx` |
| **DocumentEditor** | stable | Owner-only editor for a legal document draft. | Admin legal document editing. | Public legal rendering; use LegalDocumentView. | admin-legal | migration pending | labelled fields pending; owner-only boundary | `src/components/compliance/document-editor.tsx` |
| **FaqPreview** | stable | FAQ preview section. | Landing FaqPreview slot. | The full FAQ page. | landing, faq | migration pending | disclosure semantics review pending | `src/components/sections/faq-preview.tsx` |
| **FeaturedCategories** | stable | Category tiles. | Landing FeaturedCategories slot. | Catalog filters. | landing, catalog | migration pending | link semantics | `src/components/sections/featured-categories.tsx` |
| **Footer** | stable | Storefront footer with navigation, policy links, and server-resolved legal identity. | Storefront shell via the Footer slot. | Admin shell; use the admin sidebar/topbar. | global, legal | migration pending | landmark contentinfo; link review pending | `src/components/layout/footer.tsx` |
| **Header** | stable | Storefront header with brand, navigation, locale, account, and cart. | Storefront shell via the Header slot. | Admin shell. | global | migration pending | landmark banner; mobile nav focus review pending | `src/components/layout/header.tsx` |
| **HeroSection** | stable | Landing hero. | Landing HeroSection slot. | Institutional page headers. | landing | migration pending | heading order; image alt pending | `src/components/sections/hero-section.tsx` |
| **LegalDocumentView** | stable | Renders legal content, TOC, warnings, and the Terms/Privacy screen override. | Inside LegalDocumentPage. | The admin editor. | legal | migration pending | TOC/anchor review pending | `src/components/sections/legal-document-view.tsx` |
| **LegalPageLayout** | stable | Shared institutional/legal page layout. | About/Contact/FAQ/legal shells. | Storefront commerce screens. | legal, institutional | migration pending | landmark review pending | `src/components/sections/legal-page-layout.tsx` |
| **NewsletterSection** | stable | Newsletter signup section. | Landing NewsletterSection slot. | Contact form. | landing, newsletter | migration pending | form labels pending | `src/components/sections/newsletter-section.tsx` |
| **PdpMediaGallery** | stable | Product media gallery resolved on the server. | Product detail media region. | Catalog card media. | pdp | migration pending | image alt review pending | `src/components/pdp/pdp-media-gallery.tsx` |
| **PreferencesModal** | stable | Granular cookie preference modal. | Cookie banner preferences action. | Checkout consent. | global | migration pending | dialog focus trap review pending | `src/components/consent/preferences-modal.tsx` |
| **ProductCard** | stable | Catalog product tile with media, title, price, and stock state. | Catalog and related-product grids. | Cart lines or order lines; those show variant/quantity. | catalog | migration pending | link semantics; image alt review pending | `src/components/catalog/product-card.tsx` |
| **ProductCardSlot** | stable | Theme-aware catalog product card fallback. | Catalog grid slot fallback. | Admin product rows; use the admin data table. | catalog | migration pending | link semantics; image alt review pending | `src/components/catalog/product-card-slot.tsx` |
| **ProductDetailClient** | beta | Interactive PDP shell: media, options, stock, quantity, cart, and booking. | Product detail page until split. | Any new surface; split into PdpMediaGallery/PdpBuyBox/PdpDetails/PdpBooking (ISS-204). | pdp | migration pending | oversized (458 lines); option semantics review pending | `src/components/pdp/product-detail-client.tsx` |
| **PromoBar** | beta | Promotional message bar. | Storefront shell; register through the PromoBar slot (ISS-204). | Rendered directly inside Header (current defect, DS-M03). | global | migration pending | region name pending | `src/components/layout/promo-bar.tsx` |
| **ReadinessPanel** | stable | Legal/compliance readiness summary. | Admin legal settings and release preflight. | Public legal pages. | admin-legal | migration pending | status semantics pending | `src/components/compliance/readiness-panel.tsx` |
| **StatutoryIdentity** | stable | Mexico statutory identity block rendered outside theme overrides. | Footer/server layout; never inside a replaceable footer slot. | A theme pack or client component. | legal, global | migration pending | definition list semantics; must remain server-rendered | `src/components/compliance/statutory-identity.tsx` |
| **TrustStrip** | stable | Trust signals strip. | Landing TrustStrip slot. | Checkout trust copy; checkout owns its own reassurance region. | landing | migration pending | list semantics | `src/components/sections/trust-strip.tsx` |

## Surfaces

| Component | Status | Purpose | Use when | Do not use when | Owner surface | Tokens | A11y | File |
|---|---|---|---|---|---|---|---|---|
| **LegalDocumentPage** | stable | DB-backed legal document page; resolves the legal bundle server-side. | Terms/Privacy routes. | Client components or theme packs that need the DB. | legal | migration pending | landmark/heading review pending | `src/components/sections/legal-document-page.tsx` |

## Planned / not yet built

These are deliberately not built yet. Do not create an ad-hoc version; build the listed issue
instead. A `Later` capability needs a promotion issue before it becomes buildable.

| Component | Layer | Purpose | Issue |
|---|---|---|---|
| Alert | atom | Tone/title/action/dismissible message. | ISS-201 |
| Badge | atom | Tone/size status pill. | ISS-201 |
| Button | atom | Primary/secondary/outline/ghost/destructive/link actions. | ISS-201 |
| Card | atom | Surface container with padding/variants. | ISS-201 |
| Checkbox | atom | Boolean choice with label/error association. | ISS-201 |
| Field | atom | Label + control + hint + error; owns id/aria-describedby. | ISS-201 |
| IconButton | atom | Icon-only action with required accessible name. | ISS-201 |
| Input | atom | Text/email/password/number/search field. | ISS-201 |
| Label | atom | Programmatic control label. | ISS-201 |
| Money | atom | Integer minor-unit money formatter. | ISS-201 |
| Radio | atom | Single choice in a group. | ISS-201 |
| Select | atom | Native select first; custom listbox later. | ISS-201 |
| Skeleton | atom | Loading placeholder without layout shift. | ISS-201 |
| Spinner | atom | Loading indicator with accessible label. | ISS-201 |
| Switch | atom | On/off setting. | ISS-201 |
| Table primitives | atom | Semantic table, head, body, row, cell, caption. | ISS-201 |
| Textarea | atom | Multi-line text field. | ISS-201 |
| AdminEmptyState | molecule | Admin empty region with create/import. | ISS-203 |
| AdminFilterBar | molecule | Search, filters, active chips, reset. | ISS-203 |
| AdminPageHeader | molecule | Admin title/breadcrumbs/actions. | ISS-203 |
| EmptyState | molecule | Explanation + primary action for an empty region. | ISS-201 |
| ErrorState | molecule | Human message + retry/support action. | ISS-201 |
| FormField | molecule | Field composition for forms. | ISS-201 |
| PageHeader | molecule | Title, description, breadcrumbs, actions. | ISS-201 |
| PaginationBar | molecule | Prev/next, page numbers, page size. | ISS-201 |
| PriceBlock | molecule | Price + compare-at + discount badge. | ISS-201 |
| QuantityStepper | molecule | Minus/input/plus quantity control. | ISS-201 |
| SearchField | molecule | Input + icon + clear + submit. | ISS-201 |
| ThemeSwitcher | molecule | Theme/mode/density switcher gated by config. | ISS-200 |
| AdminDataTable | organism | Toolbar + table + empty + pagination. | ISS-203 |
| AdminShell | surface | Admin sidebar/topbar/page-header/content chrome. | ISS-203 |
| AdminTemplate | surface | Admin list/detail/form page contract. | ISS-203 |
| AuthTemplate | surface | Card/form/footer auth shell. | ISS-204 |
| CheckoutTemplate | surface | Form/summary/consent/submit/error regions. | ISS-204 |
| ErrorTemplate | surface | Code/message/actions error/not-found shell. | ISS-204 |
| LegalTemplate | surface | TOC/body/meta/warnings legal shell. | ISS-204 |
| StorefrontTemplate | surface | Promo/header/main/footer/overlay shell. | ISS-204 |

## How to add an entry

1. Reuse or extend an existing entry first. 2. If new, classify the layer. 3. Add the component.
4. Add a manifest entry with purpose/whenToUse/whenNotToUse/status/owner/tokens/a11y.
5. Run `npm run catalog:build`. 6. Add a test. See the contributor guide for the full recipe.
