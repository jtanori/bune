# Storefront Audit — All Remaining Pages (Public + Commerce Flow)

**Date:** 2026-12-05
**Branch audited:** `arena/1789fed8-com` (from `main` @ `d9432ab`)
**Scope:** every page not covered by the two prior audits — home, catalog,
PDP, cart (+ drawer), checkout, contact, about, FAQ, the six legal pages,
404 — plus the global chrome (header/footer/promo/consent/newsletter),
SEO/sitemap/robots, and the planned storefront pages.
**Companions:** `DASHBOARD-AUDIT.md` (admin), `ACCOUNT-AUDIT.md` (customer panel).
Findings already covered there (checkout drops `userId`, demo prefill,
order-page auth, booking picker UTC) are cross-referenced.
**Method:** static code review only. Every finding cites file + line evidence.
**Status:** `Implemented (unverified)` — audit only, no code changed.

---

## 0. Executive summary

The storefront is **correctly wired but visually and commercially empty**.
The plumbing (slots, themes, SEO builders, JSON-LD, i18n) is genuinely good —
but the shopper-facing surface has **no product images anywhere**, no
pagination, no related products, no reviews, no wishlist, and a checkout that
hides line items, shipping, and tax until after purchase. A visitor can browse
and buy, but nothing on the storefront sells.

| Verdict | Count |
|---|---|
| Critical (stale catalog / inactive variants purchasable / fake free shipping) | 4 |
| High security / integrity / conversion blockers | 9 |
| Medium incoherences / anti-patterns | 13 |
| Pages with no SEO metadata | 8 of 14 |
| Product images rendered anywhere | 0 (table populated, never displayed) |
| `next/image` usage | 0 |

**The five things that most block real sales:**

1. **No images.** `next/image` is never used; home/catalog/PDP all render a
   single-letter placeholder (`title.charAt(0)`). `product_images` rows are
   loaded on the PDP and then discarded by the gallery fallback. The shop
   looks like a database dump, not a store.
2. **Home/catalog/PDP are statically prerendered with no `revalidate`.**
   They have no `export const dynamic` / `revalidate`, so Next prerenders
   them at build time against the build DB. New products, price changes, and
   stock changes don't appear until redeploy (or the build fails without a DB).
3. **Deactivated variants are still purchasable on the PDP.** The PDP page
   queries `productVariants` directly with no `isActive` filter (the catalog
   *service* filters, the page bypasses it). A variant the merchant
   deactivated in admin still renders and can be added to cart.
4. **Free shipping is fake.** Promo bar says *"Free shipping on orders over
   $100"*, the cart drawer shows progress toward $100 — but checkout always
   charges a flat $5 (`CHECKOUT_SHIPPING_IN_CENTS = 500`) and never checks
   the threshold. The promise is never kept.
5. **Checkout hides the purchase.** The default fallback shows only a
   subtotal — no line items, no shipping, no tax, no total — and collects no
   phone number (the address schema has no phone field). Customers pay a
   total they never saw itemised.

---

## 1. Inventory map

| # | Page | File | Metadata | Dynamic |
|---|---|---|---|---|
| 1 | Home `/` | `[locale]/page.tsx` (186) | ✗ | ✗ (static) |
| 2 | Catalog `/catalog` | `[locale]/catalog/page.tsx` (244) | ✓ | ✗ (static) |
| 3 | PDP `/products/[slug]` | `[locale]/products/[slug]/page.tsx` (283) | ✓ | ✗ (static) |
| 4 | Cart `/cart` | `[locale]/cart/page.tsx` (108) | ✗ | `force-dynamic` |
| 5 | Checkout `/checkout` | `[locale]/checkout/page.tsx` (216) | ✗ | `force-dynamic` |
| 6 | Contact `/contact` | `[locale]/contact/page.tsx` (27) + `contact-content.tsx` | ✗ | — |
| 7 | About `/about` | `[locale]/about/page.tsx` (50) | ✗ | — |
| 8 | FAQ `/faq` | `[locale]/faq/page.tsx` (43) | ✗ | — |
| 9 | Legal ×6 (`/terms /privacy /cookies /shipping /refunds /accessibility`) | 6× one-liners → `legal-document-page.tsx` | ✗ | — |
| 10 | 404 | `[locale]/not-found.tsx` (15) | — | — |
| 11 | Chrome: header, footer, promo bar, cookie banner/modal, newsletter, cart drawer | `components/{layout,consent,sections,cart}/` | — | — |
| 12 | SEO: `sitemap.ts`, `robots.ts`, `spec` routes | `src/app/` | — | sitemap `force-dynamic` |

---

## 2. Cross-cutting findings

### 2.1 Critical

**F-C01 · Storefront catalog pages are static with no revalidation (C).**
Home, catalog, and PDP export neither `dynamic` nor `revalidate`. In Next 15
they are prerendered at build time — querying the *build-time* database.
Consequences: (a) products created/edited/archived in admin don't appear
until redeploy; (b) stock badges go stale (oversell risk in display, though
checkout re-checks); (c) builds without DB access fail or bake empty pages.
Cart/checkout correctly use `force-dynamic`; the browsing pages should use
`revalidate = 60` (ISR) or `force-dynamic` until a cache strategy exists.
**Fix (S):** add `export const revalidate = 60` (or `force-dynamic` for PDP)
+ `generateStaticParams` decision recorded; add an E2E that creates a product
and sees it without redeploy.

**Re-baselined 2026-12-09 (ISS-190 / #176) — the premise was wrong.** Measured on
the production build *before* any code change: `/en`, `/en/catalog` and
`/en/products/<slug>` are all `ƒ (Dynamic)` in the build route table and all
return `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`
with no `x-nextjs-cache`. They were never prerendered — the localized shell reads
cookies (theme/session) and catalog/PDP read request headers (`searchParams`,
CSP nonce) — so `revalidate = 60` has nothing to invalidate. #176 now states the
measured mode explicitly (`export const dynamic = "force-dynamic"`) and covers
the no-redeploy property by test (`product-visibility-no-redeploy.spec.ts`). The
cacheable-shell split is the only path to ISR here and needs its own ADR; CDN
headers and tag invalidation stay with ISS-162 / #83.

**F-C02 · Inactive variants purchasable on PDP (C).**
`products/[slug]/page.tsx:80-84` selects all variants with no `isActive`
filter. `catalogService.getProductBySlug` filters `isActive = true`, but the
page bypasses the service. A deactivated variant (admin edit → uncheck
Active) still renders as a pill and can be added to cart; checkout then
reserves stock for it. **Fix (S):** filter `eq(productVariants.isActive, true)`
in the page query (or use the service).

**F-C03 · Free-shipping promise never honoured (C, trust).**
Promo bar (`Navigation.promoBar`: *"Free shipping on orders over $100"*),
drawer progress bar (`CartDrawer.tsx:17-19`, threshold $100), and checkout
(`CHECKOUT_SHIPPING_IN_CENTS = 500` flat, `checkout/service.ts:116`) are
three disconnected implementations. Orders over $100 still pay $5.
**Fix (S):** single policy function `shippingFor(subtotal)` used by drawer,
checkout, and order totals; or remove the promo/progress copy until the
policy exists.

**Resolved 2026-12-09 (ISS-208 / #114):** `src/config/policy.ts` is the single
source (`freeThresholdInCents`, `standardInCents`, `shippingForSubtotal`). The
promo copy interpolates the configured threshold, the cart drawer uses the same
progress helper, and checkout computes shipping from the cart subtotal before
order creation. Values remain matching: $100 threshold, $5 standard shipping.

**F-C04 · First-variant bias everywhere (C, correctness).**
Home (`page.tsx:49`), catalog (`catalog/page.tsx:72`), PDP slot/JSON-LD
(`products/[slug]/page.tsx:147,217`), and booking picker all use
`variants[0]` for price/stock/SKU. Multi-variant products show the first
variant's price even if it's the most expensive/out-of-stock/inactive;
catalog stock badge reflects one variant only; JSON-LD `sku` is the first
variant's. **Fix (M):** price *range* (min–max) + total/min stock across
active variants; PDP defaults to the first *in-stock* variant.

**Partially addressed, deliberately not closed (2026-12-09, ISS-190 / #176).**
The catalog no longer takes `variants[0]` blindly: the display variant is the
first by `is_active DESC, created_at, id` (active preferred, all-inactive
fallback) and home uses the same rule, so card price and stock agree. Price
ranges, total stock across active variants, inactive-variant purchase blocking,
and PDP defaults remain **ISS-192** — #176 does not touch PDP variant selection.

### 2.2 Performance & scaling

**F-P01 · N+1 queries on every browsing page (H).**
Home: 1 + 8×(variants + inventory) queries. Catalog: 1 + N×(variants +
inventory) for *all* products. PDP: 1 + N×inventory. All wrapped in
`Promise.all` (parallel, but still N+1 round trips). At 500 products the
catalog page issues ~1,000 queries per request. **Fix (M):** single joined
query (`db.query.products.findMany({ with: { variants: { with: {
inventoryLevel: true } } } })` — the pattern `catalogService` already uses)
or `inArray` batching.

**Resolved 2026-12-09 (ISS-190 / #176).** Home is one relational read, PDP one
relational read, and the catalog is two statements (count + page) plus the
category list — pinned by statement-count tests on a `debug` client and by
before/after HTTP measurements (catalog 69 → 4 statements at 33 products; home
19 → 3). The catalog count stayed at 4 while the fixture count went 33 → 333,
which is the property that was missing.

**F-P02 · Catalog loads everything, filters in memory, renders everything (H).**
No pagination, no SQL `WHERE` for search/category/stock/attributes, no
`LIMIT`. `showingCount` counts the filtered set but there is no total, no
page size, no "load more". **Fix (M):** SQL filtering + pagination (shared
with admin lists — dashboard D-02).

**Resolved 2026-12-09 (ISS-190 / #176).** Filtering (`q`, `category`, `type`,
`inStock=1`, `attr_*`), sorting, counting and paging are SQL predicates with a
24-row window and the ADR-039 depth cap (40,000). The admin lists and the
storefront share the *policy* (`src/lib/pagination.ts`: cap, page parser,
literal-search escaping) but keep separate footers, because they page different
things in different namespaces — no second pagination component was added.

**F-P03 · No images, no `next/image`, no loading states (H).**
Zero `next/image` imports; no `loading.tsx`/`error.tsx` anywhere under
`[locale]`; no skeletons. Every page is a blocking server render with no
streaming fallback. **Fix (M):** `next/image` with `sizes`/`priority` for
the hero/first card; `loading.tsx` skeletons for catalog/PDP.

### 2.3 Security & integrity (storefront)

**F-S01 · Contact form always reports success (H).**
`submitContactFormAction` catches *all* errors and returns `{success:true}`;
`submitContactMessage` only emails (no persistence — ISS-127 planned). A
mail outage = silent data loss with a success message. No honeypot, no rate
limit, no consent (contrast newsletter, which has honeypot + dedupe).
**Fix (M):** persist-first (ISS-127 Phase C), return real errors, add
honeypot + rate limit now.

**F-S02 · Contact `From` spoofing (M).**
`contact/service.ts` sends `from: "<customer name>" <customer@email>` —
the store's mail provider will fail SPF/DKIM for arbitrary domains and the
message may be rejected or flagged. Should be store `From` + `Reply-To`
customer (ISS-127 already notes `replyTo` is missing). **Fix (S):** with
ISS-127 Phase A.

**F-S03 · Cart drawer/server divergence, errors swallowed (H).**
`CartProvider` keeps a `sessionStorage` cart whose prices come from PDP
props (stale the moment admin changes a price); `updateItem`/`removeItem`
optimistically mutate local state then `.catch(() => {})` the server call —
failures are invisible and the two carts diverge silently. `clearCart`
clears only `sessionStorage`, not the server cart. Drawer hardcodes `"USD"`
in `formatMoney` (MXN carts display `$`). **Fix (M):** server cart as source
of truth (fetch on open), surface errors, use cart currency, clear both.

**F-S04 · Cart line shows unit price, not line total (M).**
`cart/page.tsx` renders `unitPriceInCents` per line (no × quantity). A line
of 3 × $29.99 displays "$29.99" above a subtotal that includes $89.97.
**Fix (S):** show unit + line total.

**F-S05 · Checkout email/address unvalidated server-side (M).**
`checkoutAction` passes raw strings; invalid email → Zod throw → 500 page
(no error boundary). Country is free text truncated to 2 chars (no ISO
validation); no phone field exists at all. **Fix (S):** Zod-validate at the
action boundary, map to inline errors; add phone to schema + form.

### 2.4 i18n holes (storefront)

Key parity holds, but hardcoded English is scattered across the shopper flow:

| File | Hardcoded |
|---|---|
| `checkout/page.tsx:179` | `Order Subtotal:` |
| `cart/page.tsx` | `Update` button |
| `orders/[orderNumber]/page.tsx` | `Subtotal/Tax/Shipping/Total` (account audit) |
| `product-detail-client.tsx` | Breadcrumb `Home`/`Catalog` (should be `tNav`), `✓` trust icons are fine |
| `hero-section.tsx` | `COMMERCE CORE v1.0`, `Verified`, `01 / INVENTORY`, `SELECT FOR UPDATE Concurrency Safe`, `Stripe + Conekta + Replay Ledger`, `Durable Async Queue + Presigned S3 PDFs` — developer jargon in *both* locales |
| `featured-categories.tsx` | Tags `PHYSICAL`, `INSTANT PDF` |
| `brand-logo.tsx` | `EST. 2025` |
| `header.tsx` (mobile) | Menu labels from `storeConfig` (English) vs desktop `t()` |
| `account-popover.tsx` | `aria-label="Account menu"` |
| `booking-slot-picker.tsx` | All picker copy (account audit) |
| `owner-setup/page.tsx` | Entire page (no namespace) |

Plus: `Catalog.inStockOnly` key exists but there is **no in-stock UI control**
to use it; `pdp.relatedProducts` / `pdp.addedToCart` keys exist with no UI;
footer `labelKey` fallback silently shows English `label` if a key is missing.

### 2.5 SEO gaps

**F-SEO01 · Only 2 of 14 pages have metadata.** Catalog + PDP have
`generateMetadata`; home, about, contact, FAQ, all six legal pages, cart,
checkout have none — they inherit the layout default *"Commerce Starter /
Production-ready modular e-commerce"* (identical title/description for every
page). **Fix (S):** `buildPageMetadata` for every public page (the builder
already exists and is tested).

**F-SEO02 · Sitemap omits all institutional pages.** `sitemap.ts` emits only
`/` + `/catalog` + products. About/contact/FAQ/terms/privacy/cookies/
shipping/refunds/accessibility are never in the sitemap. **Fix (S):** add
static entries with hreflang parity.

**F-SEO03 · No FAQPage / Organization JSON-LD.** FAQ content is plain divs;
no `FAQPage` structured data (a free rich-result win). No `Organization` /
`WebSite` (with `SearchAction`) JSON-LD on home. **Fix (S):** extend
`json-ld.ts` builders (pure + unit-tested pattern already established).

**F-SEO04 · OG images depend on product images that are never rendered.**
PDP metadata passes `productImages.url`, but since no product has images
(F-IMG01 below), OG/Twitter cards are text-only in practice.

### 2.6 Usability & accessibility (storefront)

- **No breadcrumbs UI** on PDP (JSON-LD only) — the client renders a text
  breadcrumb with hardcoded `Home`/`Catalog` labels.
- **No related products, no reviews, no wishlist, no share, no recently
  viewed** — PDP is a dead end after add-to-cart.
- **Variant pills** have no `aria-pressed`, no stock indication, no
  out-of-stock disabling (out-of-stock variants remain selectable; only the
  submit button disables).
- **Accordions** (PDP + FAQ preview) have no `aria-expanded`/`aria-controls`;
  FAQ page isn't expandable at all (always-open divs).
- **Catalog filters** are a GET form with no labels (`<label>` missing on
  search/category/sort — placeholder-only), no facet UI for attributes or
  in-stock, no result-count semantics for screen readers.
- **Checkout labels** have no `htmlFor`/`id` pairing; no `autoComplete`
  attributes (name/address/postal should be `name`, `street-address`,
  `postal-code`, etc.).
- **Cart drawer:** no focus trap, no Escape close, no `aria-modal`; backdrop
  click only. Quantity steppers have no `aria-label`s.
- **No skip link**, no `loading`/`error` boundaries, 404 page is a bare
  centered block with no search or popular links.

---

## 3. Per-page evaluation

### 3.1 Home `/`

**Works:** Slot architecture (Hero/FeaturedGrid/Categories/Trust/Story/FAQ/
Newsletter all overridable); featured grid with stock badges; newsletter
section with honeypot + states.

**Issues:** F-C01 (static), F-P01 (N+1), F-C04 (first-variant), no images,
"featured" = first 8 rows in DB order (no featured flag, no curation),
`FeaturedCategories` ignores DB categories (hardcoded apparel + `?q=Architecture`
hack), hero right panel is engineering jargon, secondary CTA → `/about`
(not booking/catalog), trust strip describes internals not benefits, no
bestsellers/new/sale/booking sections, no metadata (F-SEO01).

**Quick wins:**
- P0 [S] `revalidate`/dynamic (F-C01); price range + total stock (F-C04).
- P1 [M] Real product images (F-IMG01) + `next/image`.
- P1 [S] Featured flag (`products.metadata.featured` or a `featured` column)
  + curated sections: Bestsellers (by order count), New arrivals, On sale,
  Booking spotlight.
- P1 [S] Rewrite hero/trust copy for shoppers (delivery, returns, support);
  secondary CTA → featured booking product or catalog.
- P2 [M] Social proof (reviews/testimonials once reviews exist); shop-the-look.

### 3.2 Catalog `/catalog`

**Works:** Search + category + sort + attribute facets (URL-level); sale
badges; ItemList JSON-LD; canonical correctly unfiltered; empty state with
reset.

**Issues:** F-C01/F-P01/F-P02/F-C04; `?type=` documented in PAGES_SPEC but
**not parsed** (no type filter at all); `inStock` parsed but no UI control;
attribute facets have no UI (URL-only); search covers title+description only
(not SKU/category); `featured` sort is a no-op (`return 0`); no pagination;
no images; filter inputs unlabeled.

**Quick wins:**
- P0 [M] SQL filtering + pagination + joined query (F-P01/F-P02).
- P1 [S] Type filter UI (Physical/Digital/Booking/Service) + in-stock
  checkbox (key already exists) + attribute facet UI generated from distinct
  attribute keys/values.
- P1 [S] Search SKU + category name; real "featured" ordering (created desc
  or featured flag); labelled controls.
- P1 [M] Images on cards; price range; grid/list toggle.
- P2 [M] Faceted counts ("Apparel (12)"); saved filters; recently viewed.

### 3.3 PDP `/products/[slug]`

**Works:** Variants + customizations (server-validated), sale pricing,
attributes spec list, breadcrumbs (JSON-LD), Product+Offer+Breadcrumb
JSON-LD, booking picker for booking products, stock badge, SKU display.

**Issues:** F-C01/F-C02/F-C04; gallery discards images (single letter);
booking picker only for first variant, hardcoded 30 min, UTC times, login
wall with no redirect; no related products/reviews/wishlist/share; variant
pills lack stock/aria; quantity max from selected variant but out-of-stock
variants selectable; accordions inaccessible; no delivery estimate; no
"notify me when back in stock" for out-of-stock.

**Quick wins:**
- P0 [S] Active-variant filter (F-C02); default to first in-stock variant.
- P1 [M] Real gallery (`next/image`, thumbnails, zoom, alt text from
  `product_images`); booking picker per selected variant with real duration
  from `booking_configs` + customer-TZ times + login redirect with `next`.
- P1 [S] Related products (same category/type) + recently viewed (cookie);
  share buttons (copy link); delivery estimate from `weightGrams`/
  `dimensionsJson` (fields exist, unused on PDP).
- P1 [M] Reviews (needs table — §4); wishlist toggle (needs table).
- P2 [S] Back-in-stock notify (email capture → job); stock-per-variant pills.

### 3.4 Cart `/cart` + CartDrawer

**Works:** Server cart with customization snapshots; free-shipping progress
(drawer); quantity/remove; subtotal server-computed on the page.

**Issues:** F-S03 (dual carts, swallowed errors, USD hardcode), F-S04 (unit
vs line total), no images, no stock warnings (quantity > available only
clamped by input `max`, no message), no promo code, no shipping estimate,
no save-for-later, no empty-cart recommendations, drawer a11y (no trap/
Escape), `clearCart` doesn't clear server cart.

**Quick wins:**
- P0 [M] Single source of truth (server cart); surface errors; cart currency.
- P1 [S] Line totals + images + stock warnings ("Only 2 left", "Out of stock
  — remove"); shipping estimate preview (once F-C03 policy exists).
- P1 [M] Promo codes (with discounts engine — dashboard §4.3); save for
  later; abandoned-cart email (needs job + consent).
- P2 [S] Empty-cart recommendations; recently viewed.

### 3.5 Checkout `/checkout`

**Works:** Server pricing policy (shipping/tax constants), payment error
banners (allowlisted codes), idempotent retry planner, theme screen hook.

**Issues:** Account-audit U-C01/U-D08 (identity dropped, demo prefill);
fallback shows **no line items** (items only in theme props — default theme
customers can't review their cart); no shipping/tax/total preview (surprise
total on order page); no phone field; no payment method choice (provider
silent); no consent checkboxes (ISS-126); no order notes; `redirect("/cart")`
without locale; labels unlabeled; no `autoComplete`; no express wallets.

**Quick wins:**
- P0 [S] Render line items + shipping + tax + total in the fallback (mirror
  the theme props); fix locale redirect (`/${locale}/cart`).
- P1 [M] Phone field + address validation + `autoComplete`; payment method
  selector (Stripe card vs Conekta OXXO) once provider choice is exposed;
  consent checkboxes (ISS-126).
- P1 [S] "Logged in as …" + address book prefill (account ISS-183).
- P2 [M] Express checkout (Stripe Link / OXXO voucher display); order notes;
  gift options.

### 3.6 Contact `/contact`

**Works:** Clean form, success state, Zod validation in service, HTML
escaping in the email body.

**Issues:** F-S01 (always success, no persistence), F-S02 (From spoofing),
no honeypot/rate limit/consent, no error display (failure = silent no-op),
labels unlabeled, no attachment, no order lookup, no acknowledgment email,
no response-time expectation beyond static hours text.

**Quick wins:**
- P0 [M] Persist-first + real errors (ISS-127 Phase C); honeypot + rate limit.
- P1 [S] `Reply-To` + store `From` (ISS-127 Phase A); customer acknowledgment
  email with ticket reference; labelled inputs.
- P1 [M] Order-aware form (prefill from `/orders/[n]` "contact us" link);
  topic select (order/return/booking/privacy) routing to the right inbox.
- P2 [S] Attachment upload (S3) for damage/return photos.

### 3.7 About `/about` + FAQ `/faq`

**Works:** i18n copy, theme screen hooks, FAQ preview on home links through.

**Issues:** Starter-generic copy (not merchant brand — `storeConfig.brand`
unused); FAQ is 3 questions duplicated from home (no expansion, no search,
no categories, no FAQPage JSON-LD); no metadata; no CTA; no team/story
media; no accessibility of FAQ (not expandable, no headings hierarchy beyond
h2 per item — actually correct, but no summary/detail semantics).

**Quick wins:**
- P1 [S] Metadata + FAQPage JSON-LD; expandable FAQ (details/summary or
  accessible accordion) + search + categories.
- P1 [M] Merchant-editable About (CMS-lite: `app_settings` or a
  `pages` table) — currently copy changes require redeploy.
- P2 [S] CTA row (shop / contact / book); team section.

### 3.8 Legal pages ×6

**Works:** Best-architected pages in the storefront: DB-backed versioned
documents, draft banner that themes cannot remove, version + updated date,
TOC with anchor links, escaped rendering (no raw HTML), cookie-preferences
button on `/cookies`.

**Issues:** Content is TODO templates (correctly bannered — production
blocked until ISS-126 owner review); no metadata (F-SEO01); no print
stylesheet; TOC stacks above content on mobile; no per-document
`generateMetadata`; locale fallback behaviour (missing es-MX doc → en?)
is invisible to the reader (no "translated version unavailable" note).

**Quick wins:**
- P1 [S] Metadata per document (title + summary); print CSS; mobile TOC
  collapse.
- P1 [M] ISS-126 owner editor (admin side) + MX pack — the content fix.
- P2 [S] "Was this helpful?" feedback + link to contact/privacy officer.

### 3.9 404 `/not-found`

**Works:** i18n title/body, home link.

**Issues:** `text-muted-foreground` (off-theme token), `min-h-screen` inside
the layout's header/footer chrome (double chrome + excess height), no
search, no popular links, no locale hint.

**Quick wins:**
- P1 [S] Search box + popular categories/products + contact link; fix token;
  remove double chrome height.

### 3.10 Global chrome (header / footer / promo / consent / newsletter)

**Works:** Locale-aware header with cart/account/search; footer with legal
identity block + cookie preferences; granular cookie consent (banner +
modal); newsletter with honeypot/dedupe/states.

**Issues:** Promo/free-shipping incoherence (F-C03); header Home label is
the brand name; mobile menu untranslated; locale switcher loses path;
footer shows **fake legal identity** (`123 Architecture Ave`, `+1 (555)
000-0000`, `support@commerce-starter.dev`) and generic social URLs
(`twitter.com`, `github.com`) in production; payment badges are text;
consent is client-only (no server record, no version, gates nothing —
no analytics/marketing cookies exist to gate); newsletter `source` always
`"footer"` even on home; no unsubscribe path yet (ISS-127).

**Quick wins:**
- P0 [S] F-C03 policy alignment; footer identity must come from
  `legal_settings` (ISS-125 already resolves it — the fake `storeConfig`
  address/phone should not render when identity is pending).
- P1 [S] Locale-preserving switcher; translated mobile menu; real social
  URLs from settings (or hide until configured).
- P1 [M] Consent versioning + server record (ISS-126/127); gate any future
  analytics behind it; newsletter source per placement + consent checkbox.

---

## 4. Planned pages & features — evaluation

| Planned | Source | Assessment |
|---|---|---|
| `/unsubscribe?token=…` | ISS-127 Phase B | Well-spec'd (signed token, GET-confirm/POST-mutate, 180d expiry). Storefront addition: footer "Unsubscribe" link + account preference (account audit §4.2). |
| Legal owner editor + MX pack | ISS-126 | Admin-side; storefront impact is content + consent at checkout + footer identity block. Correctly sequenced before launch. |
| Contact inbox (admin) | ISS-127 Phase C | Storefront impact: persist-first form, acknowledgment email, ticket reference. Add a public "your ticket" lookup? (email + reference) — useful and cheap once persisted. |
| Search results page | — (not spec'd) | Header search dumps to `catalog?q=`. A dedicated results view with facets/counts is the catalog page itself — keep it there, don't fork. |
| Wishlist / reviews / compare | — (not spec'd) | All need tables. Reviews are the highest-value missing trust signal; wishlist is the highest-value missing retention signal. Spec both. |
| Gift cards | — | Needs balance ledger + checkout integration. Defer until discounts exist. |
| Multi-currency / multi-language catalog | — | Prices are per-variant currency already; storefront assumes one currency per cart. Defer. |

---

## 5. Prioritised roadmap

### Sprint 0 — Correctness (1 week)

| # | Item | Findings | Effort |
|---|---|---|---|
| 0.1 | `revalidate`/dynamic on home/catalog/PDP | F-C01 | S |
| 0.2 | Active-variant filter on PDP | F-C02 | S |
| 0.3 | Free-shipping policy single source (or remove copy) | F-C03 | S |
| 0.4 | Checkout fallback: line items + shipping/tax/total; locale redirect | §3.5 | S |
| 0.5 | Contact: real errors (stop always-success) | F-S01 | S |
| 0.6 | Metadata for all public pages; sitemap static entries | F-SEO01/02 | S |

### Sprint 1 — Sell (2–3 weeks)

| # | Item | Findings | Effort |
|---|---|---|---|
| 1.1 | Product images end-to-end (`next/image`, gallery, cards) | F-IMG01/F-P03 | M |
| 1.2 | Joined queries + catalog pagination/filters (type, in-stock, facets) | F-P01/P02 | M |
| 1.3 | Price ranges + total stock (kill first-variant bias) | F-C04 | M |
| 1.4 | Cart single source of truth + line totals + currency | F-S03/S04 | M |
| 1.5 | PDP: related products, share, delivery estimate, booking per-variant | §3.3 | M |
| 1.6 | FAQ expansion + FAQPage JSON-LD; home curation sections | §3.1/3.7 | S |
| 1.7 | i18n sweep (hardcoded strings, labels, autocomplete) | §2.4 | M |

### Sprint 2 — Trust & retention (3–5 weeks)

| # | Item | Findings | Effort |
|---|---|---|---|
| 2.1 | Reviews + ratings (table, PDP, catalog badges, JSON-LD) | §4 | M |
| 2.2 | Wishlist (table, PDP/catalog toggles, account tab) | §4 | M |
| 2.3 | Promo codes + real free-shipping engine | §3.4 | M |
| 2.4 | Contact persist-first + acknowledgment + ticket lookup (ISS-127) | F-S01 | M |
| 2.5 | Consent versioning + unsubscribe (ISS-126/127 storefront) | §3.10 | M |
| 2.6 | CMS-lite for About/FAQ/home sections (no redeploy for copy) | §3.7 | M |
| 2.7 | Back-in-stock notify; abandoned-cart recovery | §3.3/3.4 | M |

### Suggested issue breakdown


> **Numbering (re-planned 2026-12-05).** The suggested block in this
> document is **ISS-190…ISS-199** (7 issues). `ISS-131` belongs to the legal-mode
> guard (PR #72) and `ISS-156`…`ISS-167` to `GLOBAL-AUDIT.md`; see
> `ISSUES.md` for the full allocation. Cite the document IDs (`C-01`, `U-C01`,
> `F-C01`) in commits — they never change.

- **ISS-190** ([#176](https://github.com/jtanori/com/issues/176)) — Storefront rendering: ISR/dynamic decision, joined queries, pagination (F-C01, F-P01/P02).
- **ISS-191** — Product media end-to-end (images, gallery, `next/image`) (F-IMG01).
- **ISS-192** — Catalog/PDP correctness: active variants, price ranges, type/facet filters (F-C02/C04).
- **ISS-193** — Cart/checkout coherence: single cart truth, totals preview, shipping policy (F-C03, F-S03/S04).
- **ISS-194** — SEO completion: metadata everywhere, sitemap, FAQ/Organization JSON-LD (F-SEO01–03).
- **ISS-195** — Reviews + wishlist (trust/retention).
- **ISS-196** — Storefront i18n/a11y sweep (labels, accordions, drawer trap, hardcoded copy).

---

## Appendix A. Evidence index

- Static pages: no `dynamic`/`revalidate` in `page.tsx` (home), `catalog/page.tsx`, `products/[slug]/page.tsx` (vs `force-dynamic` in cart/checkout).
- Inactive variants: `products/[slug]/page.tsx:80-84` (no `isActive`) vs `catalog/service.ts:78,96` (filtered).
- Free shipping: `promo-bar` copy + `CartDrawer.tsx:17-19` ($100) vs `checkout/service.ts:32,116` ($5 flat).
- First variant: `page.tsx:49`, `catalog/page.tsx:72`, `products/[slug]/page.tsx:147,217`.
- N+1: `page.tsx:42`, `catalog/page.tsx:66`, `products/[slug]/page.tsx:88` (`Promise.all` per product/variant).
- No images: `grep next/image src` → 0; gallery `pdp-media-gallery.tsx` returns `title.charAt(0)`; home/catalog cards same pattern.
- Catalog type missing: `catalog/page.tsx:51` parses `q/category/inStock/sort` only; `inStock` has no UI control.
- Checkout fallback items: `checkout/page.tsx:177-189` (subtotal only) vs theme props `:201-211` (items present).
- Demo prefill: `checkout/page.tsx:104,119,129,139,149,159,169`.
- Contact always-success: `actions/contact.ts:22-27` (catch → still `success:true`); From: `contact/service.ts:31`.
- Cart divergence: `cart-provider.tsx` (`sessionStorage`, `.catch(()=>{})`, `clearCart` local-only); drawer USD: `CartDrawer.tsx` (`formatMoney(…, "USD")`).
- Cart line total: `cart/page.tsx` renders `unitPriceInCents` only.
- Sitemap: `sitemap.ts:24` (`["", "/catalog"]` only).
- Metadata: only catalog + PDP export `generateMetadata`.
- Fake footer identity: `store.config.ts:54-62` (`123 Architecture Ave`, `+1 (555) 000-0000`, generic socials) rendered by `footer.tsx`.
- Legal TODOs: `compliance/packs/base/index.ts` (20+ `TODO:` bodies, EN + ES).

## Appendix B. What is genuinely good (keep it)

- Slot/screen architecture — every section overridable without touching routes.
- SEO builders are pure, unit-tested, and correctly handle canonical/hreflang/
  JSON-LD escaping (`serializeJsonLd`); catalog canonical correctly excludes
  facet params.
- Legal pages: versioned DB documents, non-removable draft banner, escaped
  rendering, TOC — the right shape for ISS-126 to build on.
- Newsletter: honeypot, case-insensitive dedupe, PII never logged, i18n states.
- Checkout payment-error allowlist + idempotent retry planner (pure, tested).
- Customizations (ISS-115) resolved server-side everywhere; PDP re-prices
  nothing client-side.
- Cookie consent is granular (banner + preferences modal) even if it
  currently gates nothing.

### 2026-12-11 addendum — SEO re-audit (`50ea5f1`)

Re-run of §2.5 against a real PostgreSQL 16 runtime. The owning document for the
SEO re-audit is [`SEO-AUDIT.md`](./SEO-AUDIT.md); findings are referenced, not
restated (procedure §5).

- **F-SEO02 (sitemap) — Addressed.** 28 URLs, 56 hreflang entries, 6 `lastmod`,
  correct exclusions.
- **F-SEO01 (metadata) — Partially addressed.** Home/about/contact/FAQ + PDP +
  catalog + status now emit their own metadata; the six legal pages and
  cart/login/register still return the layout default title and no canonical.
  Remaining scope owned by **F-SEO06**.
- **F-SEO03 (FAQPage/Organization) — Partially addressed.** FAQPage shipped and
  verified; `Organization`/`WebSite` JSON-LD was never built → **F-SEO07**.
- **F-SEO04 (OG images) — Advanced.** Product images exist and PDP emits
  `og:image`; home/catalog/institutional pages still have none → **F-SEO08**.
- **New — F-SEO05 (H):** a missing product URL returns **HTTP 200** (soft-404),
  caused by `products/[slug]/loading.tsx` streaming before `notFound()`.
- **New — no admin SEO surface:** product editor has details/images/prompts
  only, no SEO columns, no `seo.*` settings.
- **New (second pass) —** categories have no indexable landing page (`F-SEO16`),
  product schema has no `brand`/`gtin`/`mpn` (`F-SEO14`), sale price never
  reaches structured data (`F-SEO15`), slug renames have no redirect map
  (`F-SEO19`). Features and issue list: `SEO-AUDIT.md` §11–§12.
