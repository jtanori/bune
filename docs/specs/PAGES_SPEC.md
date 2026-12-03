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

| Slot / Provider | Component | Responsibility |
| :--- | :--- | :--- |
| `NextIntlClientProvider` | `next-intl` | Supplies bilingual translations (`en`, `es-MX`) |
| `ThemeProvider` | `src/themes/theme-provider.tsx` | Injects `:root` and `.dark` CSS variables for the active theme |
| `CookieConsentProvider` | `src/components/consent/*` | Manages GDPR/Privacy consent state (`commerce_cookie_consent`) |
| `CartProvider` | `src/components/cart/cart-provider.tsx` | Manages client cart items, quantities, and slide-over drawer state |
| `PromoBar` (Slot) | `Header` top bar | Announces store-wide promotions (e.g. free shipping threshold) |
| `Header` (Slot) | `src/components/layout/header.tsx` | `[BrandLogo] <-> [Nav Menu] <-> [Search, Locale, Cart, AccountPopover]` |
| `CartDrawer` | `src/components/cart/cart-drawer.tsx` | Slide-over cart with free-shipping progress bar & checkout trigger |
| `Footer` (Slot) | `src/components/layout/footer.tsx` | 4-column institutional links, newsletter, and copyright; copy and link labels resolve through the `Navigation` catalog (`footerTagline`, `footerCopyright`, `footerLinks.*`) |
| `CookieBanner` | `src/components/consent/cookie-banner.tsx` | Non-intrusive bottom consent banner + granular modal |

---

## 3. Storefront Page Specifications

### 3.1 Marketing Landing Page (`/[locale]`)
- **File:** `src/app/[locale]/page.tsx`
- **i18n Namespace:** `Home`
- **Ordered Layout Slots:**
  1. `HeroSection`: Headline, badge, subtitle, primary CTA (`/catalog`), secondary CTA (featured consultation/booking).
  2. `FeaturedGrid`: Up to 4 active products from PostgreSQL (`products` + `product_variants`).
  3. `FeaturedCategories`: Visual cards for Physical Goods, Digital Deliverables, and 1-on-1 Consultations.
  4. `TrustStrip`: 3-column value propositions (Express Delivery, 30-Day Guarantee, End-to-End Security).
  5. `BrandStory`: Editorial narrative section with link to `/about`.
  6. `FaqPreview`: Top common questions with link to `/faq`.
  7. `NewsletterSection`: Email capture block.
- **Config Toggles (`ThemePreset.layout`):**
  - `showPromoBar`, `showTrustStrip`, `showBrandStory`, `showFaqPreview`, `showNewsletter`

### 3.2 Filterable Catalog Page (`/[locale]/catalog`)
- **File:** `src/app/[locale]/catalog/page.tsx`
- **Slot:** Every result card renders through `<StoreSlot name="ProductCard">` with a client fallback
  (`src/components/catalog/product-card-slot.tsx`). Slot props are serializable (no callbacks or server-only objects).
- **i18n Namespace:** `Catalog`
- **Search Params Contract:**
  - `?q=<string>`: Case-insensitive keyword search on title/description.
  - `?type=physical|digital|booking`: Filter by product type.
  - `?sort=featured|price-asc|price-desc|newest`: Deterministic ordering.
  - `?attr_<key>=<value>` (ISS-113): Narrows the grid to products whose public
    `products.attributes[key]` matches (case-insensitive exact match). Multiple `attr_` params
    combine with AND; the filter bar preserves active facets as hidden inputs across GET submissions.
- **Sale pricing (ISS-113):** Cards receive optional `compareAtPriceInCents` (display-only —
  checkout and providers always charge `priceInCents`). When strictly above the current price the
  fallback renders a `Catalog.sale` badge plus the strikethrough "was" price.
- **Required Empty State:** Renders `Catalog.noProductsFound` with a reset filters link when 0 products match.

### 3.3 Interactive Product Detail Page (`/[locale]/products/[slug]`)
- **File:** `src/app/[locale]/products/[slug]/page.tsx`
- **i18n Namespaces:** `pdp`, `Booking`
- **Behavior by `product.productType`:**
  - `physical`: Renders variant pills, stock status badge, quantity stepper, and Add to Cart button.
  - `digital`: Renders variant pills, instant AI/PDF delivery notice, and Add to Cart button.
  - `booking`: Renders session duration variant pills (e.g. 30-min vs 60-min) and mounts `<BookingSlotPicker />` (`src/components/pdp/booking-slot-picker.tsx`) to fetch live specialist availability via `getAvailableBookingSlotsAction`.
- **Slots:** The media gallery resolves through `<StoreSlot name="PdpMediaGallery">` on the server and is passed into
  the client PDP component as a node; the stock badge stays client-side. Booking products render
  `<StoreSlot name="BookingSlotPicker">` with `{ variantId, durationMinutes }`, falling back to the existing picker.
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

### 3.4 Checkout & Order Confirmation (`/[locale]/checkout` & `/[locale]/orders/[orderNumber]`)
- **Files:** `src/app/[locale]/checkout/page.tsx`, `src/app/[locale]/orders/[orderNumber]/page.tsx`
- **i18n Namespaces:** `Checkout`, `orders`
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
  routes to the order page *without* `placed=1` — an order that could not be sent for payment is
  never presented as placed.

### 3.5 Institutional & Legal Pages
All 7 institutional routes share a clean editorial layout under `Pages` i18n namespace.
The about, contact, FAQ, terms, and privacy routes render through `<CommerceScreen>` with
`toInstitutionalScreenProps` (`AboutScreen`, `ContactScreen`, `FaqScreen`, `TermsScreen`,
`PrivacyScreen`); the existing server-rendered markup is passed as `fallback`, so a registered
screen pack can replace it without changing the default output. The contact route keeps its
interactive form in a client component (`src/components/sections/contact-content.tsx`) so screen
resolution still happens on the server.
- `/[locale]/about` — Brand story, mission, and architectural principles.
- `/[locale]/contact` — Interactive support form wired to `submitContactAction` (dispatches SMTP email).
- `/[locale]/faq` — Categorized accordion questions covering shipping, returns, and consultations.
- `/[locale]/terms` — Terms of Service.
- `/[locale]/privacy` — GDPR/CCPA Privacy Policy.
- `/[locale]/cookies` — Cookie Policy and preference trigger.
- `/[locale]/shipping` — Global logistics, customs, and return policy.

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
  5. `security`: Password update form and TOTP Two-Factor Authentication controls.

### 4.2 Shared Admin & Collaborator Portal (`/[locale]/admin/*`)
- **Directory:** `src/app/[locale]/admin/`
- **i18n Namespaces:** `Admin`, `Collaborator`
- **Role-Scoped Capabilities (`src/modules/auth/permissions.ts`):**
  - **Collaborator Views (`role === "collaborator"`):**
    - `/admin/my-sessions`: Launch Jitsi video room, mark `completed`, mark `no_show` (after 10-min grace period), and record private specialist notes.
    - `/admin/my-orders`: Strictly operational view of assigned orders (**zero revenue or financial fields exposed**).
    - `/admin/my-calendar`: Weekly recurring availability editor (Mon–Sun) and vacation/date exception manager.
    - `/admin/my-profile`: Specialist display name, bio, and specialties editor.
  - **Administrator Views (`role === "admin"`):**
    - `/admin`: Store KPIs, revenue metrics, and inventory adjustment controls.
    - `/admin/products/new`: Create `physical`, `digital`, or `booking` products (with duration, buffer, and assignee mode).
    - `/admin/orders`: All store orders with specialist assignment dropdown.
    - `/admin/bookings`: All store consultations with specialist reassignment (`<AdminBookingActions />`).
    - `/admin/users`: User directory and role management (`customer` | `collaborator` | `admin`).
    - `/admin/jobs`: Durable PostgreSQL job queue inspector.

---

## 5. Slot-Level Override Recipes

To replace a default page section in a custom theme or integration without modifying the route file:

~~~tsx
import { registerSlotOverride } from "@/themes";

function CustomEditorialHero({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <section className="py-24 text-center" style={{ backgroundColor: "var(--surface-elevated)" }}>
      <h1 className="text-5xl font-serif">{title}</h1>
      <p className="mt-4 text-lg opacity-80">{subtitle}</p>
    </section>
  );
}

// Register during app initialization:
registerSlotOverride("HeroSection", CustomEditorialHero);
~~~
