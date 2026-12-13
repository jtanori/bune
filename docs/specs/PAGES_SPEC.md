# Commerce Starter — Default Pages & Slots Specification (`PAGES_SPEC.md`)

**Version:** 1.0.0  
**Status:** Authoritative Standard  
**App Router Root:** `src/app/[locale]/*`

---

## 1. Purpose

This specification defines the **route structure, required data contracts, layout slots, and override hooks** for every default page in Commerce Starter. Any theme or downstream integration that adheres to this specification can customize or replace page sections without breaking navigation, SEO, i18n, cart state, or booking workflows.

---

## 2. Global Storefront Shell (`src/app/[locale]/layout.tsx`)

Every public and customer-facing route is wrapped in the localized root shell:

| Slot / Provider                       | Component                                             | Responsibility                                                                                                                                                                                                  |
| :------------------------------------ | :---------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NextIntlClientProvider`              | `next-intl`                                           | Supplies bilingual translations (`en`, `es-MX`)                                                                                                                                                                 |
| Generated theme CSS + `ThemeProvider` | `src/app/layout.tsx`, `src/themes/theme-provider.tsx` | Root layout loads the checked-in preset CSS; the locale layout pins Bune by default and server-renders validated theme, mode and density. The client provider is switcher context only and does not inject CSS. |
| `CookieConsentProvider`               | `src/components/consent/*`                            | Manages GDPR/Privacy consent state (`commerce_cookie_consent`)                                                                                                                                                  |
| `CartProvider`                        | `src/providers/cart-provider.tsx`                     | Manages client cart items, quantities, and slide-over drawer state                                                                                                                                              |
| `PromoBar` (Slot)                     | `src/components/layout/promo-bar.tsx`                 | Links to the actual shipping policy when enabled; no guessed rates or currency                                                                                                                                  |
| `Header` (Slot)                       | `src/components/layout/header.tsx`                    | `[BrandLogo] <-> [Nav Menu] <-> [Search, Locale, Cart, AccountPopover]`                                                                                                                                         |
| `CartDrawer`                          | `src/components/cart/CartDrawer.tsx`                  | Slide-over cart with free-shipping progress bar & checkout trigger                                                                                                                                              |
| `Footer` (Slot)                       | `src/components/layout/footer.tsx`                    | Brand, legal identity, configured links, copyright and cookie preferences; copy and link labels resolve through the `Navigation` catalog (`footerTagline`, `footerCopyright`, `footerLinks.*`)                  |
| `CookieBanner`                        | `src/components/consent/cookie-banner.tsx`            | Named consent region + native preferences dialog with Escape and focus return                                                                                                                                   |

---

## 3. Storefront Page Specifications

### 3.1 Marketing Landing Page (`/[locale]`)

- **File:** `src/app/[locale]/page.tsx`
- **i18n Namespace:** `Home`
- **Ordered Layout Slots:**
  1. `HeroSection`: One eligible product, automatic or selected in [Business settings](./ADMIN_SPEC.md#home-page-featured-product-bune-lite). Render its title as the single h1, description when present, cover, money, valid saving and localized PDP/catalog actions. No eligible product means a localized heading and catalog action, not a sample product.
  2. `TrustStrip`: One row of real shipping, account, contact and returns links. No provider or delivery promises.
  3. `FeaturedGrid`: Up to four products by largest monetary saving, not percentage. Cards link to PDPs, not one-click orders.
  4. `FeaturedCategories`: Empty fallback, no placeholder or gap. A banner editor is not part of Lite.
  5. `BrandStory`: Inset brand band linking to `/about`.
  6. `FaqPreview`: Collapsed FAQ disclosures and `/faq` link. The FAQ page and JSON-LD use the same answers.
  7. `NewsletterSection`: Feature-gated signup with an unchecked, required consent control and a separate privacy link.
- **Theme pack overrides:** the regions above render through typed `<StoreSlot>` contracts, so a bundled
  pack can replace a region's presentation without changing order or route behavior. The `bune-retail`
  pack overrides `HeroSection` only; the rest are styled by its preset.
- **Required Empty State (state 4 — first launch):** With no eligible products the `FeaturedGrid`
  region keeps its heading and renders `Home.featuredEmptyTitle` / `featuredEmptyHint` with a
  `Home.featuredEmptyCta` link to the catalog, rather than an empty grid
  (`data-testid="featured-grid-empty"`). This says **no featured products**, not **no products**.
  Sold-out products may remain in the catalog. The hero fallback, home metadata, inherited locale
  description, About and footer do not advertise specific inventory or link to a fixed category.
- **Responsive and keyboard behavior:** keep the saving below the photo. Below `sm`, stack FAQ,
  signup controls and footer groups; do not remove the legal identity or move policy links into
  labels. Escape and Close discard edits and return focus to the opener. Save from the disappearing
  banner returns focus to the persistent footer preferences button; otherwise keep the opener.
- **Composition:** The legacy root `ThemePreset.layout` field and its page-visibility/style values were removed by ISS-200. Presets provide visual tokens only; they do not hide or reorder page regions. Use a `CommerceScreensPack` or typed slot override to customize a region while preserving route and business behavior.
- **Layout tokens:** The §3.3 container, gutter, header-height, and z-index values live separately in `ThemePreset.layoutTokens`. They style a surface; they do not configure which sections render.
- **Live data:** `force-dynamic`. The route reads the validated `storefront.heroProductId` separately
  from cached policy settings. One SQL statement excludes blank titles and ranks active, stocked
  display variants before limiting. It adds any eligible pin after that limit and fetches the
  descriptions and covers in the same statement. Even an out-of-grid pin uses the same catalog
  snapshot without reordering the grid or requiring another product query. A missing, invalid
  or unavailable pin resolves to the first card or `null`. If only the pin query fails,
  `getHeroProductId` warns and uses Automatic without changing the selection. This does not hide
  catalog failures or supply defaults to the admin editor. A separate bounded list of up to 12
  active categories feeds the screen contract only; it is not a banner or picker data source.
  See [offer rules](../domains/catalog-inventory.md#home-offers-bune-lite).
- **Grid money:** one currency (MXN when eligible, else first eligible code ascending), no FX.
  Compare-at minus price, floored at zero, then newest product and descending ID. Non-sale items
  can fill remaining slots; no false savings label or compare-at. Catalog sort semantics below
  are unchanged.

### 3.2 Filterable Catalog Page (`/[locale]/catalog`)

- **File:** `src/app/[locale]/catalog/page.tsx`
- **Route data:** `catalog-data.ts` is a thin adapter — parse (`parseCatalogFilters`) → query
  (`loadCatalogPage` in `src/modules/catalog/browse.ts`) → view model. Filtering, sorting, counting
  and paging live in SQL; the route composes. Loading renders through `StorefrontTemplate` with
  `state="loading"`; no-result renders pass `state="empty"` while keeping the header and filters.
- **Rendering mode (ISS-190, measured):** `export const dynamic = "force-dynamic"`. The route reads
  `searchParams` and the localized shell reads cookies, so it is request-time by construction and
  `revalidate` would be inert. CDN headers and tag invalidation are #83's scope. The filter bar uses
  the shared `Input`/`Select`/`Button` atoms — no raw controls.
- **Slot:** Every result card renders through `<StoreSlot name="ProductCard">` with a client fallback
  (`src/components/catalog/product-card-slot.tsx`). Slot props are serializable (no callbacks or server-only objects).
- **i18n Namespace:** `Catalog`
- **Search Params Contract (ISS-190 / #176):** every filter below is a SQL predicate; the route
  never loads a row it does not render.
  - `?q=<string>`: Case-insensitive keyword search on **title and description only**, capped at 100
    characters and wildcard-escaped — a literal `%` or `_` is a character, not a SQL wildcard.
  - `?category=<slug>`: Matches the category slug; unknown slugs match nothing (never a crash).
  - `?type=physical|digital|booking|service`: Filter by product type; any other value means no type
    filter. The select for it is ISS-192 — the value is preserved across GET submissions meanwhile.
  - `?inStock=1`: Only products whose **display variant** has `available_stock > 0`. Any other value
    (including `0`) disables the filter.
  - `?sort=featured|newest|price-asc|price-desc`: `featured` is **newest-first**
    (`created_at DESC, id DESC`) and `newest` is its explicit alias; the catalog has no
    merchandising column. `price-*` sorts on the display variant's price with `id` as the tie-break
    so equal prices never reorder between pages.
  - `?page=<n>`: 1-based. Absent, malformed, repeated or unsafe values fall back to 1; a valid page
    beyond `STOREFRONT_MAX_PAGE` (40,000) is clamped so the cap notice is visible instead of
    silently restarting at page 1.
- **Display variant (decision 5):** cards show the first variant ordered by
  `is_active DESC, created_at ASC, id ASC` — an active variant when one exists, otherwise the
  product's first variant (so an all-inactive product still renders with its real price and stock
  rather than disappearing or showing `0`). PDP keeps **every** variant; inactive-variant
  correctness and price ranges belong to ISS-192.
- **Pagination:** 24 products per page (an even 3/4-column grid), constant two statements per page
  (count + page rows) plus the category filter list. The route-owned footer
  (`catalog-pagination.tsx`) renders Previous/Next and the current page; it preserves `q`,
  `category`, `type`, `inStock`, `sort` and every `attr_*`, and omits `page=1` so the canonical URL
  stays clean. No second pagination component exists — it reuses `Button` + `Link` and the shared
  bounded-page helpers in `src/lib/pagination.ts`.
- **Page-state contract:**

  | Condition                                 | UI                                                                         |
  | ----------------------------------------- | -------------------------------------------------------------------------- |
  | `totalCount === 0` and filters active     | `catalog-no-results` empty state with `Clear all filters`                  |
  | `totalCount === 0` and no filters         | `catalog-empty` empty state                                                |
  | `totalCount > 0` and no rows on this page | `catalog-page-out-of-range`: honest total + `Back to the first page`       |
  | page 40,000 with rows remaining           | `role="status"` cap notice instead of Next (ADR-039 wording), no Next link |
  | otherwise                                 | grid + `Showing {start}–{end} of {total} products` + Previous/Next         |

  The range line reports `Showing {total} products` (no range) on an out-of-range page, because a
  page with no rows has no range to report.
  - `?attr_<key>=<value>` (ISS-113): Narrows the grid to products whose public
    `products.attributes[key]` matches (case-insensitive exact match). Multiple `attr_` params
    combine with AND; the filter bar preserves active facets as hidden inputs across GET submissions.

- **Sale pricing (ISS-113):** Cards receive optional `compareAtPriceInCents` (display-only —
  checkout and providers always charge `priceInCents`). When strictly above the current price the
  fallback renders a `Catalog.sale` badge plus the strikethrough "was" price.
- **Required Empty State (state 2 — no results):** Two variants, because they need different next steps
  (DESIGN-SYSTEM_SPEC §5.4.1). With **any** active filter (`q`, `category`, `inStock=1`, or an `attr_`
  facet) the grid renders `Catalog.emptyFilteredTitle` / `emptyFilteredHint` with a
  `Catalog.clearFilters` link to the unfiltered catalog. With **no** active filter it renders
  `Catalog.emptyCatalogTitle` / `emptyCatalogHint` and **no** reset action, because resetting nothing
  sends the shopper in a circle. Both render through `EmptyState` inside the `grid` region with the
  page header and filter bar intact, and expose `data-testid="catalog-no-results"` or
  `"catalog-empty"` respectively.

### 3.3 Interactive Product Detail Page (`/[locale]/products/[slug]`)

- **File:** `src/app/[locale]/products/[slug]/page.tsx`
- **Route data (ISS-190):** `product-data.ts` owns one relational read — product, **every** variant
  with its inventory level, images, and customization options with values — in a constant number of
  statements regardless of variant count. No `is_active` filter is applied here (ISS-192 owns that).
  The page keeps metadata, JSON-LD, slot composition, and the `CommerceScreen` boundary, and exports
  `dynamic = "force-dynamic"` (it reads the CSP nonce from headers). The client controller
  delegates to `PdpMediaGallery`, `PdpBuyBox`, `PdpDetails`, and `PdpBooking`.
- **i18n Namespaces:** `pdp`, `Booking`
- **Behavior by `product.productType`:**
  - `physical`: Renders variant pills, stock status badge, quantity stepper, and Add to Cart button.
  - `digital`: Renders variant pills, instant AI/PDF delivery notice, and Add to Cart button.
  - `booking`: Renders session duration variant pills (e.g. 30-min vs 60-min) and mounts `<BookingSlotPicker />` (`src/components/pdp/booking-slot-picker.tsx`) to fetch live specialist availability via `getAvailableBookingSlotsAction`.
- **Slots:** The media gallery resolves through `<StoreSlot name="PdpMediaGallery">` on the server and is passed into
  the client PDP component as a node; the stock badge stays client-side. The initial variant uses
  catalog display order. The default 4:3 media well uses the first owned upload or neutral art. Booking products render
  `<StoreSlot name="BookingSlotPicker">` with `{ variantId, durationMinutes }`, falling back to the existing picker.
- **Component inventory:** The generated `docs/specs/COMPONENT-CATALOG.md` records shared component
  layer, ownership, and token consumption. For example, `ProductDetailClient`'s root `gap-12` maps to
  the `space-12` token; this is styling metadata, not a page-specific layout override.
- **Sale pricing & specs (ISS-113):** The price block renders a `pdp.sale` badge and a strikethrough
  compare-at price when the selected variant's `compare_at_price_in_cents` is strictly above its
  price (display-only; the cart charges `priceInCents`). Public `products.attributes` render as a
  spec list under the `pdp.specTitle` heading when non-empty.
- **Purchase-time customizations (ISS-115):** When the product has `product_options`, the PDP
  renders an input per option between the quantity stepper and Add to Cart — `select` (dropdown
  with `(+amount)` delta chips), `text` (free text, max 200 chars), `checkbox` (single-value
  add-on). Required options show a `pdp.requiredOptionHint` and gate the submit button until
  satisfied. Only option-id references / free text are sent to `addToCartAction`; labels and
  price deltas are re-resolved and re-priced server-side from `product_option_values`.

### 3.3b Cart (`/[locale]/cart`)

- **Files:** `src/app/[locale]/cart/page.tsx`, `src/components/cart/cart-empty-state.tsx`
- **i18n Namespace:** `Cart`
- **Populated:** `Card`, `Money`, `Input` and `Button` preserve the existing line actions while
  letting the quantity, remove and checkout controls wrap on narrow screens. Lines use the variant
  currency; a subtotal uses the cart currency. These are not interchangeable: see the
  [currency release check](../domains/payments.md#cart-currency-preflight).
- **Required Empty State (state 3 — empty cart):** When the cart has no lines the `empty` region
  replaces both `lines` and `summary`: no subtotal, no checkout CTA. It renders `CartEmptyState`
  (`Cart.empty` + `Cart.emptyHint`) with "Continue Shopping" and "Browse the catalog"
  (`data-testid="cart-empty"`). The cart drawer renders the **same** component
  (`data-testid="cart-drawer-empty"`), so the two surfaces cannot describe an empty basket
  differently. `/checkout` never renders an empty-cart state; it redirects here (DESIGN-SYSTEM_SPEC
  §5.3 Cart region order).

### 3.4 Checkout & Order Confirmation (`/[locale]/checkout` & `/[locale]/orders/[orderNumber]`)

- **Files:** `src/app/[locale]/checkout/page.tsx`, `src/app/[locale]/orders/[orderNumber]/page.tsx`
- **i18n Namespaces:** `Checkout`, `orders`
- **Checkout surface:** `Field`/`Input` associate each label with its required control. The route
  no longer supplies a sample buyer, email or shipping address. Autocomplete hints permit the
  buyer's own browser to fill the form. Two required `Checkbox` controls remain unchecked in
  `LegalConsent`, with the policy links outside their labels. `Alert` preserves the translated
  failure and consent states. The amount shown is the cart subtotal, not a final quote.
- **Transactional Contract:**
  - Submits cart items to `checkoutAction(formData)`.
  - Customization selections (ISS-115) are snapshotted into `order_items.options_snapshot`
    (option name, purchased label/text, frozen price delta) during the checkout transaction;
    order totals include the server-computed deltas via the effective unit price. The order
    confirmation page and the confirmation email render the snapshot lines per item.
  - If cart contains a `booking` item (`bookingSlotStart`, `bookingSlotEnd`), `reserveSlotForCheckout` acquires a `SELECT ... FOR UPDATE` row lock on the specialist profile, verifies zero overlap, creates the `confirmed` booking with Jitsi video/voice URLs, and sends a confirmation email via Mailpit SMTP.
- **Payment Navigation Contract (ISS-105):** `checkoutAction` results and thrown
  `CheckoutPaymentError`s resolve through `planCheckoutNavigation`
  (`src/modules/payments/checkout.ts`). A created provider session redirects the buyer to the
  provider `redirectUrl` (Stripe/Conekta hosted page). `payment_failed` / `payment_pending`
  re-render `/checkout?payment=<code>` with the translated `Checkout.paymentFailed` /
  `Checkout.paymentPending` banner (allowlisted codes only; the cart survives a failed attempt so
  the buyer can retry). The unconfigured deterministic flow lands on
  `/orders/<n>?placed=1&payment=payment_not_configured`, where the order page renders the
  `Checkout.paymentNotConfigured` notice. A `session_created` result without a `redirectUrl`
  routes to the order page _without_ `placed=1` — an order that could not be sent for payment is
  never presented as placed.

### 3.5 Institutional & Legal Pages

**Admin inbox:** `/admin/contact` lists persisted enquiries (capability
`contact:manage`), defaults to the `open` status, excludes spam, and exposes
audited transitions `open → read → replied` plus `spam ↔ open` (ISS-167).

Rows expose the notification and acknowledgment delivery state. A terminal
notification failure offers **Retry**; a retained notification or acknowledgment
claim shows pending/unknown, suppresses Retry, and blocks delete until it is
reconciled. Delete requires explicit confirmation and is audited without the
message content. Retained claims are resolved per delivery through the
documented reconciliation command, never by retrying an uncertain send. During a
guarded rollback, submissions are stored as pending/unknown with the
acknowledgment disabled and no Retry until the delivery freeze is cleared; after
clearing it, reconcile each frozen row to `failed` before Retry becomes
available.

**Inbox empty states (state 1 — inbox zero):** the empty region resolves through
`classifyContactInboxEmpty` (`src/app/[locale]/admin/contact/contact-inbox-empty.tsx`):

| Condition                                            | Region                                            | `data-inbox-state` |
| ---------------------------------------------------- | ------------------------------------------------- | ------------------ |
| the whole inbox has never received a message         | first-run copy                                    | `first-run`        |
| `?status=all` with history but nothing unhandled     | `Admin.inboxZeroAll` — an affirmative all-clear   | `inbox-zero`       |
| `?status=open` with nothing waiting on a person      | `Admin.inboxZero`                                 | `inbox-zero`       |
| any other status tab that is empty while mail exists | `Admin.contactEmpty` + a "view all messages" link | `filtered`         |

The distinction is the contract: an empty `spam` tab must never be announced as
inbox zero, or the operator stops trusting the badge.

There are nine institutional/legal routes. `/about`, `/contact`, and `/faq`
retain their existing `Pages` UI and `CommerceScreen` hooks. `/contact` posts to
`submitContactFormAction`, which persists to `contact_messages` **before**
notifying the store and renders one of four honest outcomes
(`contact-success`, `contact-stored`, `contact-rate-limited`, `contact-error`)
instead of an unconditional success banner (ISS-167). Its honeypot field is
hidden from both sighted users and assistive technology.

**Contact consent (ISS-127).** The form requires an explicit privacy-notice
checkbox before the submit control (`data-testid="contact-consent"`, policy link
outside the label). The server — not the browser's `required` attribute — refuses
a submission without acceptance (`consent_required`, nothing stored, no
rate-limit budget consumed), and stores the legal version the visitor was shown
plus the acceptance timestamp. The acknowledgement email is a separate
best-effort send with its own recorded state.

### Newsletter unsubscribe (`/[locale]/unsubscribe`)

- **File:** `src/app/[locale]/unsubscribe/page.tsx` · **i18n namespace:** `Unsubscribe`
- **Query:** `token` (signed, stateless; 180-day maximum age) and, after the
  action, `status`.
- **GET never mutates.** The page verifies the token and renders a confirmation
  with the address **masked**; a mail scanner or link-preview bot following the
  URL cannot unsubscribe anyone. Only the POST (`confirmUnsubscribeAction`)
  mutates, and it is idempotent — a reload shows the recorded result through
  `?status=` rather than re-submitting.
- **Outcomes, each with its own copy:** `unsubscribed`, `already_unsubscribed`,
  `not_found` (reported as success — the address is not on the list),
  `expired`, `invalid`, `unavailable`, `error`.
- **Not indexable:** `robots: noindex, nofollow`, so a one-time opt-out URL never
  appears in a search result.
- **API parity:** `GET /api/v1/newsletter/unsubscribe` verifies without mutating;
  `POST` is the idempotent unsubscribe. Both documented in the OpenAPI spec.

### Status page (`/[locale]/status`)

- **File:** `src/app/[locale]/status/page.tsx` · **i18n namespace:** `Status`
- **Public, no session, `force-dynamic`.** A cached status page is worse than
  none: it would confidently report "operational" from before the incident.
- **Four components in a fixed order** — storefront, database, email, storage —
  probed by `src/modules/status/health.ts` (pure) through
  `src/modules/status/service.ts` (real dependencies). See
  [ADR-044](../adr/ADR-044-status-page-reports-facts.md).
- **States:** `operational` / `degraded` / `outage` / `not_configured`. Overall is
  `outage` if any component is, else `degraded` if any is, else `ok`. A component
  that is not configured does **not** make the page look unwell.
- **Email is `degraded`, not green, when the transport cannot deliver** — Mailpit
  selected in production is the G-S04 defect made visible.
- **Survives maintenance mode** (`src/config/maintenance.ts` bypasses it) and
  **does not depend on the database it reports on**.
- **Linked from** the footer (`Navigation.footerLinks.zServiceStatus`) and every
  route error boundary (`Errors.statusLink`), so a visitor who already hit an
  error does not have to find the footer to learn whether it is them or the store.
- **Does not announce incidents.** It reports dependency facts; declaring a SEV is
  an operator decision recorded in `docs/operations/OPERATIONS.md`.
- **Drill:** `scripts/deploy/incident-drill.ts` asserts each phase
  (nominal → outage → maintenance → recovery); evidence in
  `reports/drills/incident-outage-2026-12-09.md`.

The six legal routes
use DB-backed `LegalDocumentPage` (ISS-125), with `Legal` UI labels and document
body copy in the registry/database, not message catalogs:

- `/[locale]/privacy` — integral privacy notice (`PrivacyScreen` supported).
- `/[locale]/terms` — purchase/service terms (`TermsScreen` supported).
- `/[locale]/cookies` — server-rendered cookie document plus a client preference button.
- `/[locale]/shipping` — delivery policy.
- `/[locale]/refunds` — returns/refunds and booking cancellation/rescheduling.
- `/[locale]/accessibility` — assistance and accessibility statement.

All six support `en` and `es-MX`. The footer links refunds/accessibility and renders
server-resolved legal identity. The simplified privacy notice is registry data
for current/future collection points, not an additional route.

Draft/demo/fallback content displays `data-testid="legal-draft-banner"` outside
replaceable screen content. Live mode requires a matching immutable reviewed
publication (content/version/reviewer/date), or uses verified history while a new
draft is edited. A mismatched published row never exposes unreviewed copy: it
shows safe history/draft with an integrity warning and blocks readiness. Archive
boundaries prevent restore-to-draft from reviving withdrawn publications.
Without publication, it renders
code defaults **as drafts**, not as a live policy. The layout uses the selected
version's date and pack/key/locale/version ID. Unknown/missing interpolation
values become localized pending-information markers, never raw tokens. All DB
content is escaped plain text; no raw HTML/MDX rendering.

`PrivacyScreen`/`TermsScreen` overrides receive safe document markup as `children`.
They must preserve the legal content/version information; the mandatory banner
remains outside the override. About/Contact/FAQ overrides also receive their
route-authored body as `children` through `toInstitutionalScreenProps`. See
`docs/domains/compliance.md` for caching, identity resolution, seeding and the
owner editor/consent scope.

---

## 4. Authenticated Portal Specifications

### 4.1 Customer Account Portal (`/[locale]/account`)

- **File:** `src/app/[locale]/account/page.tsx`
- **i18n Namespace:** `Account`
- **5-Tab Architecture (`?tab=`):**
  1. `overview`: Account email, role badge, and consultation summary metrics.
  2. `sessions`: Upcoming & past 1-on-1 consultations with **Join Video Room**, **Voice-Only Mode**, and self-serve **Cancel** (enforcing the 24-hour cutoff rule).
  3. `orders`: Order history list with status badges and totals.
  4. `deliverables`: Generated AI PDF digital deliverables ready for download.
  5. `security`: Password update form, TOTP Two-Factor Authentication controls, **Download my data** (`GET /api/v1/account/export`, session-scoped JSON attachment), the email-verification/change panel (single-use token; the address changes only after confirmation), and the account-deletion request/cancel flow (`POST/DELETE /api/v1/account/deletion`; 30-day grace, open-commerce blockers, re-authentication). The emailed link lands on `/[locale]/account/verify-email` and confirms with a POST.

### 4.2 Shared Admin & Collaborator Portal (`/[locale]/admin/*`)

- **Directory:** `src/app/[locale]/admin/`
- **i18n Namespaces:** `Admin`, `Collaborator`
- **Role-Scoped Capabilities (`src/modules/auth/permissions.ts`):**
  - **Collaborator Views (`role === "collaborator"`):**
    - `/admin/my-sessions`: Launch Jitsi video room, mark `completed`, mark `no_show` (after 10-min grace period), and record private specialist notes. Hidden/redirects when the per-user booking preference is off.
    - `/admin/my-orders`: Strictly operational view of assigned orders (**zero revenue or financial fields exposed**).
    - `/admin/my-calendar`: Weekly recurring availability editor (Mon–Sun) and vacation/date exception manager. Hidden/redirects when the per-user booking preference is off.
    - `/admin/my-profile`: Specialist display name, bio, and specialties editor; hosts the always-reachable booking-preference toggle.
  - **Administrator Views (`role === "admin"`):**
    - `/admin`: Store KPIs, revenue metrics, and inventory adjustment controls.
    - `/admin/products/new`: Create `physical`, `digital`, `booking`, or `service` products with a category, initial variant/stock, and optional JSON attributes, metadata, images, and purchase-time options. Booking duration, buffer, and assignee configuration are not provided by this form.
    - `/admin/products/import`: Upload CSV/TSV/JSON/NDJSON, preview row-level errors and create/update classification, review the deactivation list, then commit a transactional create/update catalog import (`catalog:manage`; `inventory:manage` for inventory/stock writes). Existing products update by slug/SKU; omitted variants are deactivated only after confirmation. The product list links to it beside New Product.
    - `/admin/orders`: All store orders with specialist assignment dropdown.
    - `/admin/bookings`: All store consultations with specialist reassignment (`<AdminBookingActions />`). `/admin/sessions` reports booking-overlap conflicts inline when staff reassigns a session or changes it to an active status; the database rejects the mutation and preserves the existing row.
    - `/admin/users`: User directory and governed role management; `users:manage` gates per-user and global session revocation controls. Global revocation includes the acting session but cannot prevent a sign-in already in progress from issuing a new session. Mutations are audited server-side.
    - `/admin/jobs`: Durable PostgreSQL job queue inspector.
    - `/admin/arco`: Data-subject (ARCO) request inbox (`privacy:manage`). Records offline/email requests, lists access/rectification/cancellation/opposition requests with 20+15 business-day anchors, overdue highlighting, state transitions, and response summaries; every create/update writes an audit row, but the inbox does not display an audit history. Rectification requests open `/admin/arco/[id]/rectify` for staff-mediated correction of open order/booking contact data. `/admin/arco/templates` shows the approved response wording. Account holders create their own requests through `GET/POST /api/v1/account/privacy-requests`. Retention loads legal holds and skips held entities; the inbox does not yet expose a hold control.

**Shared portal composition (ISS-203):** `admin/layout.tsx` builds the role-aware
navigation once and renders one `AdminShell`; the shell receives already-filtered
links as props and never queries the database or makes authorization decisions.
Navigation is grouped **Overview → Catalog → Sales & Bookings → Customers &
Communication → Operations (collapsible) → Account**, with owner governance in a
labelled secondary group; the client nav list marks the current route with
`aria-current` (ISS-215).
All 24 admin screen pages use `AdminTemplate` (`page-header` → optional
`toolbar` → `content`); `/admin/bookings` is a redirect-only alias, not a screen.
Create forms and the first-run wizard keep their route-specific content inside
that shared page contract. Routes own capability checks, data, query windows and
state decisions; `AdminDataTable`, `AdminFilterBar`, `AdminEmptyState`, `AdminFormSection`,
`AdminStatCard` and `AdminStatusBadge` are presentation contracts. Lists expose
loading/error/empty recovery, a route-owned pagination footer and stable table
semantics. Page structure, density and collaborator revenue contracts are specified
in [`ADMIN_SPEC.md`](./ADMIN_SPEC.md).

Density is root-scoped (`<html data-density="comfortable|compact">`), with a
`DensitySwitch` in admin-shell utilities. Selecting Compact updates the root
attribute and persists the `commerce_theme_density` cookie; no page or surface
accepts a separate density prop. Account uses `AccountSurface`, auth uses
`AuthTemplate`, and neither is nested inside admin chrome.

---

## 5. Layout Customization: Screen and Slot Overrides

Theme presets provide visual token values only. They cannot hide, reorder, or select page regions.
The legacy `ThemePreset.layout` composition field is removed; layout tokens live separately in
`ThemePreset.layoutTokens`. To change a storefront layout, choose the narrowest applicable override
while keeping route behavior and business rules intact:

- Use a typed `StorefrontSlotName` override to customize one region while the contracted screen keeps
  its order and states.
- Use a `CommerceScreensPack` when replacing a complete page surface. The screen receives its typed
  props plus the route fallback as `children` (unless the route supplied explicit children) and must
  preserve the route's data, navigation, SEO, consent, legal, checkout, inventory, and booking
  contracts. `OrderConfirmationScreen` additionally receives public deliverable metadata; rendering
  `children` retains the authorized download actions.

To replace one region without editing the route file:

```tsx
import { registerSlotOverride } from "@/themes";

function CustomEditorialHero({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <section className="bg-surface-elevated px-page-x py-section text-center text-fg-default">
      <h1 className="font-display text-5xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-4 text-lg text-fg-muted">{subtitle}</p>
    </section>
  );
}

// Register from a statically bundled ThemePack during app initialization:
registerSlotOverride("HeroSection", CustomEditorialHero);
```

A full-page implementation belongs in a typed `CommerceScreensPack` (`src/themes/screen-registry.tsx`),
registered through the static screen-pack activation path. Do not add page-composition booleans or
visibility flags to a token preset.

## 6. SEO, Structured Data & Discovery (`ISS-114`)

Search/discovery is a first-class storefront concern. Everything below is
locale-aware (routing uses `localePrefix: "always"`, locales `en` + `es-MX`) and
honors the canonical base URL from `siteUrl()` (`APP_URL` → `NEXT_PUBLIC_APP_URL`
→ `http://localhost:3000`, no trailing slash) in `src/modules/seo/site-url.ts`
— the single source of truth for absolute URLs (SEO-AC-06).

### 6.1 Metadata contract (`generateMetadata`)

- **Shared builder:** `buildPageMetadata({ locale, path, title, description?, images?, type? })`
  in `src/modules/seo/metadata.ts` returns a Next `Metadata` object with:
  - `alternates.canonical` — absolute, locale-prefixed URL for the current locale.
  - `alternates.languages` — one hreflang entry per routed locale **plus**
    `x-default` (pointing at the default locale).
  - `openGraph` — `type` (default `website`), `url`, `siteName` (from
    `storeConfig.brand.name`), `title`, `description`, `locale` (e.g. `es_MX`),
    and absolutized `images`.
  - `twitter` — `card` switches to `summary_large_image` when images exist,
    otherwise `summary`; plus `title`, `description`, `images`.
- **PDP** (`/[locale]/products/[slug]`): title = product title, description =
  product description, images = product image URLs. Archived/unknown slugs
  return empty metadata (the page 404s via `notFound()`).
- **Catalog** (`/[locale]/catalog`): title/description from the `Catalog`
  namespace; the canonical is the **unfiltered** `/[locale]/catalog` so faceted
  `?q=&category=&attr_*` URLs do not fragment indexability.

### 6.2 JSON-LD (structured data)

Pure, unit-tested builders live in `src/modules/seo/json-ld.ts` (no DB/Next
imports). All emit an explicit `@context: "https://schema.org"`.

- **Placement:** rendered as a raw inline `<script type="application/ld+json">`
  (not `next/script`) so the markup is guaranteed to be present in the SSR HTML
  for crawlers and rich-snippet validators. Payloads pass through
  `serializeJsonLd`, which escapes `<` as `\u003c` so a merchant-supplied value
  containing `</script>` can never break out of the tag.
- **PDP** uses `productPageJsonLd({ product, breadcrumb })` → a single
  `@graph` of **Product** (with nested **Offer** per variant) + **BreadcrumbList**
  (Home → Catalog → Product). Offer `price` is derived **only** from the
  variant's `priceInCents` (minor → major units); the display-only
  `compareAtPriceInCents` sale price is **never** emitted as an offer price.
  `availability` is `InStock` when `availableStock > 0`, else `OutOfStock`
  (SEO-AC-02).
- **Catalog** uses `itemListJsonLd(products)` → an **ItemList** over the visible
  grid with sequential `position` and absolute, locale-prefixed product URLs.

### 6.3 Sitemap & robots

- **`src/app/sitemap.ts`** (`MetadataRoute.Sitemap`): DB-driven at runtime.
  Emits static `/[locale]` + `/[locale]/catalog` entries and one entry per
  **non-archived** product PDP for **every** routed locale, each with
  `lastModified` from `products.updated_at` (product routes only) and
  `alternates.languages` hreflang parity (SEO-AC-01).
- **`src/app/robots.ts`** (`MetadataRoute.Robots`): allows `/`, disallows the
  sensitive routes (`/admin`, `/api`, `/checkout`, `/login`, `/account`,
  `/orders`, `/cart`, `/register`) expanded across every routed locale **and**
  an unprefixed fallback (these are locale-prefixed except `/api`), and
  references the sitemap. Never exposes admin/API/order/booking internals.

### 6.4 Newsletter lead capture

The footer `<NewsletterSection>` (`src/components/sections/newsletter-section.tsx`)
submits to `subscribeNewsletterAction` (`src/app/actions/newsletter.ts`), which:

- validates + normalizes the email (`modules/marketing/newsletter.ts`: trim →
  lowercase → Zod `email`), persists to `newsletter_subscribers` via
  `ON CONFLICT DO NOTHING` on the `lower(email)` unique index (migration 0005)
  so a repeat signup is idempotent and duplicate-safe (no 500s);
- returns `{ status: "subscribed" | "duplicate" | "invalid" | "error" }`;
- silently drops honeypot (`website` field) bot submissions;
- **never logs the email address** (PII log-hygiene rule).
  The section respects `storeConfig.features.enableNewsletter` (SEO-AC-05) and all
  copy (`Home.newsletter*`) exists in en + es-MX. One-click unsubscribe is out of
  scope for v1; removal is manual SQL until the ISS-117 Phase 3 admin viewer ships.

## 7. Admin Commerce Screens (`ISS-117` Phase 1 + `ISS-116` Prompts tab)

Shipped admin surfaces (all server components; capability re-checked per page —
see `ADMIN_SPEC.md`):

### 7.1 Orders (`/admin/orders`, `/admin/orders/[orderNumber]`)

List: status filter + search over order number and customer email; per-row
assign (`assignOrderAction`) and status (`updateOrderStatusAction`) controls.
Detail: the immutable purchase snapshot — line items with `options_snapshot`
(ISS-115 selections + price deltas), shipping/billing address snapshots, payment
records (provider/status/amount), and linked bookings — plus mark-fulfilled,
cancel, and assign actions. Refunds remain manual at the payment provider until
the payout integration lands; the detail page says so.

### 7.2 Products (`/admin/products`, `/admin/products/[id]/edit`)

List: search, productType/archive filters, stock badges highlighted at or below
`storeConfig.inventory.lowStockThreshold`. Edit: tab container with
_Details_ (scalars, attributes, variants, customization options — nested rows
serialized as JSON hidden fields consumed by `updateProductAction`) and
_Prompts_ (§7.3). Variants are reconciled, never deleted; omitted variants are
deactivated.

### 7.3 Prompts tab (`ISS-116`)

Renders the 5 deterministic drafts from `buildMarketingPrompts`
(`seo-meta-description`, `short-ad-copy`, `long-form-description`,
`email-announcement`, `bullet-features`) in the active locale (en / es-MX), each
with copy-to-clipboard (secure-context API + select-all fallback) and
download-as-`.txt`. Drafts embed merchant-supplied product text verbatim and are
rendered as plain text (no `dangerouslySetInnerHTML`); no LLM, no network, no new
tables. Capability: `catalog:manage`, enforced server-side in the page and the
actions.

## 7. Owner legal routes and required checkout consent (ISS-126)

- `/{locale}/admin/settings/legal`: owner-only Identity/Jurisdiction/Documents/
  Readiness tabs, structured draft editing, unsaved safe preview, explicit saved-
  version review/publication, archive, explicit **Restore to draft**, immutable
  publication/withdrawal history and conflict errors. Restore is audited/CAS-guarded,
  increments version and requires a new reviewed publication.
- `/{locale}/admin/compliance`: owner-only read-only both-locale checks with
  field/document edit links. Each page checks the current session capability
  before legal reads; admin/customer/collaborator cannot open either route.
- MX activation renders the statutory merchant identity outside the Footer slot
  and uses Spanish-primary bilingual drafts; disabling restores base selection.
  Unknown settings/outages retain an explicit unavailable-identity region with
  pending fields, including on cold starts; unknown is never treated as MX off.
- Checkout uses `components/consent/legal-consent.tsx`: two unchecked required
  controls with separate labels and locale-specific policy links connected by
  `aria-describedby`; opening a link must not toggle consent. Native validation is only a
  convenience: web action/shared service/API enforce both acceptances on server.
  Web errors return `?consent=consent_required|legal_unavailable` with localized
  text. API missing/false acceptance is 422; unknown/unready live state is 503.
- Server derives active document IDs/time; client versions are ignored. Known
  demo explicitly labels acceptance as demo-only. Product and booking checkout
  persist the same three order consent columns. Settled/pending replay retains
  them even if today's legal state is unready; only new orders resolve current
  readiness/versions. Acceptance and order-input validation still apply first.
- Custom checkout screens must retain these controls and call the shared server
  path. A theme cannot bypass server validation. Consent does not enable marketing.

Review and deployment procedure: `docs/guides/LEGAL-COMPLIANCE.md`.

## Admin browse pagination and detail status (ISS-203 / PR #141)

Admin browse lists use route-owned, filter-preserving server pagination: 25 visible
rows plus one lookahead, deterministic ID tie-breakers, and independent `page` /
`failedPage` windows for jobs and deliverables. Valid page values clamp at
`MAX_PAGE = 40_000` (offset ≤ 999,975); malformed, repeated, non-positive or unsafe
values normalize to page 1. At the cap, when the lookahead proves more rows exist,
a labelled `role="status"` notice replaces Next. This is an explicit depth limit,
not a successful empty result. Search/filter controls reach older rows only
when their predicates reduce the matching set. `/admin/contact` has status tabs
but no within-status search, so a status bucket with more than one million
messages remains capped. Current paginated views without operator-controlled
search/filter are `/admin/users`, `/admin/inventory`, `/admin/newsletter`,
`/admin/jobs` (recent and failed), `/admin/deliverables` (generated and failed
generations), `/admin/my-orders`, `/admin/my-sessions`, `/admin/my-calendar`
exceptions, and `/admin/customers/[id]` histories. If any such scoped result
needs rows beyond the cap, add a route-owned filter or cursor pagination before
approaching the bound. A true beyond-last page below the cap keeps the normal
empty state and Previous.
The bound and 13 measured browse indexes are documented in
[ADR-039](../adr/ADR-039-admin-pagination-work-bound.md); the performance budget
comes from a local PostgreSQL 16.16 benchmark and is not a production-latency
claim. See the route inventory and explicit bounded-preview/editor exceptions in
`docs/planning/ISS-203-LIST-INVENTORY.md` and the AC-02 closeout evidence.
Changing a filter resets its page. Pager links disable prefetch so pending client
navigation reaches the route's loading boundary.

List pages own Suspense boundaries; do not put inherited loading fallbacks above
customer, order or product detail lookups. Authorization and existence checks must
finish before streaming to preserve HTTP 404. Customer history streams only after
the customer lookup. Generic translated error recovery refreshes server data and
resets the boundary in a transition, without exposing SQL or private data.

The Users route likewise resolves `users:manage` before returning its list boundary;
it has no inherited loading fallback, so collaborator denial retains HTTP 307.

The same pre-stream capability rule applies to products, orders, customers,
inventory, jobs, newsletter, deliverables, sessions, contact and LLM costs. Their
route guard resolves before the page-local loading boundary; segment loading
must not wrap denial. Preserve existing redirect destinations (inventory: login;
other capability denials: admin), data queries, scoped pagination and frozen props.

Booking actions return fixed failure messages for unexpected errors rather than raw provider or database diagnostics.
