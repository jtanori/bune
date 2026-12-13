# Bune Retail — Visual Specification

> **Status:** Lite implemented locally; owner review and production verification pending. The product hero replaces the ink campaign. See [§11.3](#113-lite-implementation-and-comparison).
>
> **2026-12-11 addendum:** [Three storefront images](#11-new-storefront-references-2026-12-11), a [design board](#112-design-board-and-role-mapping) and the [global theme and landing-first plan](./BUNE-RETAIL-STOREFRONT-PLAN.md). Use §11 for Lite. §§1–10 record the original brief and implementation, not approval of the new direction.
>
> **Authority:** `docs/specs/DESIGN-SYSTEM_SPEC.md` §3–§6 and `docs/specs/THEMING_SPEC.md`. The repository token contract, validators, and component catalog are authoritative; this document records evidence and decisions only.
>
> **Stack-first rule:** the current stack wins. The reference pages are approved visual/branding targets, not technical, schema, API, workflow, security, policy, or legal blueprints. Preserve stack-owned routing, authorization, data boundaries, checkout/payment, consent, and governed legal content. Capability gaps are evaluation candidates (§8.1), not inferred requirements.

## 1. Theme brief

| Field                            | Value                                                                                                                                                                                                                                   |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme ID (kebab-case)            | `bune-retail`                                                                                                                                                                                                                           |
| Display name                     | `Bune.mx`                                                                                                                                                                                                                               |
| Version / review date            | `v0.1 — 2026-12-10`                                                                                                                                                                                                                     |
| Design owner / approver          | Repo owner — approved 2026-12-10 (see §9.2)                                                                                                                                                                                             |
| Source types                     | Static HTML capture + compiled CSS + self-hosted WOFF2 + desktop screenshots + source prototype                                                                                                                                         |
| Source locations and manifest    | `~/Downloads/bune/bune-static-pages/` (`manifest.json`, 24 pages, 49 assets, sha256) · `~/Downloads/bune/bune-screenshots/` (24× 1440×900) · `~/Downloads/bune/bune-assets/` · `~/Downloads/bune/web/` (prototype source, not rendered) |
| Target application surfaces      | Landing, catalog, PDP, cart, checkout (empty state only), order confirmation, auth, account, contact, governed legal/institutional pages, admin                                                                                         |
| Explicitly out-of-scope surfaces | Booking, newsletter unsubscribe, owner-setup, `/status`, `/accessibility`, product import admin                                                                                                                                         |
| Visual-fidelity status           | `Implemented, visual comparison pending`                                                                                                                                                                                                |

### Design intent

- **One-sentence direction:** a confident big-box electronics retailer rendered with editorial restraint — ink-black photographic hero, single-family Montserrat type, dense 12–14 px utility text, blue reserved for links and emphasis, amber reserved for ratings.
- **Three defining visual traits:**
  1. Ink-on-white contrast (`#0b1020` on `#ffffff`, 18.93:1) with an ink hero band and white product surfaces.
  2. A compact retail type scale: most UI text is 11–14 px; headings step 24 → 30 → 36 → 56 px, weight 700/900, tracking −0.02 em.
  3. Thin, quiet chrome: 12 px card radius, 1 px `#e2e8f0` hairline, `0 1px 3px rgba(11,16,32,0.06)` shadow, 999 px pills for micro-badges.
- **Brand-neutral rules:** pack carries palette, type, spacing, shape, elevation, motion and composition only. The wordmark, product photography, prices, stock, claims, contact details, and all legal/regulatory copy are deployment content, not pack content.
- **Known fidelity limits:** no populated checkout form exists in the source; cart/checkout captures are empty-state guards; interactive states are only inferable from utility classes; the source itself overflows horizontally at 390 px; `bg-surface-subtle` has no definition in the built CSS; 10/15/26/32 px sizes sit outside the 12-step scale.

## 2. Evidence and reference capture index

All 24 pages were rendered from the self-contained export at desktop `1440×900`, tablet `768×1024`, and mobile `390×844` (Chromium 1255 / Playwright 1.65.2, device scale 1, locale `es-MX`, light scheme, `prefers-reduced-motion: no-preference`). Montserrat loaded on every page (`document.fonts.check` true). No page had broken images or console errors.

Persisted capture package: `~/Downloads/bune/bune-render-2026-12-10/` (`shots/` 72 PNGs, `measurements.json`, `probe.js`). The harness is re-runnable; the source export remains at `~/Downloads/bune/bune-static-pages/`.

| Ref ID | Source file/page                | Page family        | State captured                                | Viewport / scale | Rendered successfully? | Evidence file or artifact        | Confidence / notes                                                       |
| ------ | ------------------------------- | ------------------ | --------------------------------------------- | ---------------- | ---------------------- | -------------------------------- | ------------------------------------------------------------------------ |
| R-01   | `pages/home.html`               | Storefront landing | Default (5 product cards)                     | 1440/768/390 ×1  | yes                    | `shots/home-*.png`               | observed                                                                 |
| R-02   | `pages/store.html`              | Catalog            | Default (12 product cards, filter rail)       | 1440/768/390 ×1  | yes                    | `shots/store-*.png`              | observed                                                                 |
| R-03   | `pages/product-hisense-75.html` | PDP                | Default (gallery + buy box + specs + reviews) | 1440/768/390 ×1  | yes                    | `shots/product-hisense-75-*.png` | observed; reviews are fixture content                                    |
| R-04   | `pages/product-tcl-50.html`     | PDP                | Default                                       | 1440/768/390 ×1  | yes                    | `shots/product-tcl-50-*.png`     | observed                                                                 |
| R-05   | `pages/cart.html`               | Cart               | Empty cart guard                              | 1440/768/390 ×1  | yes                    | `shots/cart-*.png`               | observed; populated cart not supplied                                    |
| R-06   | `pages/checkout.html`           | Checkout           | Empty checkout guard                          | 1440/768/390 ×1  | yes                    | `shots/checkout-*.png`           | observed; handout calls this `checkout-2.html`; no populated form exists |
| R-07   | `pages/checkout-success.html`   | Order result       | Populated confirmation (fixture order)        | 1440/768/390 ×1  | yes                    | `shots/checkout-success-*.png`   | observed; carrier timeline is fixture                                    |
| R-08   | `pages/auth-login.html`         | Auth               | Login form + demo role shortcuts              | 1440/768/390 ×1  | yes                    | `shots/auth-login-*.png`         | observed; demo shortcuts excluded from theme                             |
| R-09   | `pages/account.html`            | Account shell      | Overview + 4 stat cards                       | 1440/768/390 ×1  | yes                    | `shots/account-*.png`            | observed; demo identity                                                  |
| R-10   | `pages/account-orders.html`     | Account            | Order history                                 | 1440/768/390 ×1  | yes                    | `shots/account-orders-*.png`     | observed                                                                 |
| R-11   | `pages/account-returns.html`    | Account            | Return/warranty case                          | 1440/768/390 ×1  | yes                    | `shots/account-returns-*.png`    | observed; no stack workflow                                              |
| R-12   | `pages/account-invoice.html`    | Account            | SAT fiscal profile form                       | 1440/768/390 ×1  | yes                    | `shots/account-invoice-*.png`    | observed; no stack workflow                                              |
| R-13   | `pages/account-support.html`    | Account            | Ticket list                                   | 1440/768/390 ×1  | yes                    | `shots/account-support-*.png`    | observed; no stack workflow                                              |
| R-14   | `pages/account-arco.html`       | Account            | ARCO request + closure                        | 1440/768/390 ×1  | yes                    | `shots/account-arco-*.png`       | observed; backend exists, self-service screen does not                   |
| R-15   | `pages/contact.html`            | Contact/legal      | Default                                       | 1440/768/390 ×1  | yes                    | `shots/contact-*.png`            | observed; business data is fixture                                       |
| R-16   | `pages/refunds.html`            | Contact/legal      | Policy document                               | 1440/768/390 ×1  | yes                    | `shots/refunds-*.png`            | observed; copy governed, not reusable                                    |
| R-17   | `pages/privacy.html`            | Contact/legal      | Privacy notice                                | 1440/768/390 ×1  | yes                    | `shots/privacy-*.png`            | observed; copy governed                                                  |
| R-18   | `pages/terms.html`              | Contact/legal      | Terms                                         | 1440/768/390 ×1  | yes                    | `shots/terms-*.png`              | observed; copy governed                                                  |
| R-19   | `pages/cookies.html`            | Contact/legal      | Cookie policy                                 | 1440/768/390 ×1  | yes                    | `shots/cookies-*.png`            | observed; copy governed                                                  |
| R-20   | `pages/about.html`              | Contact/legal      | Brand story                                   | 1440/768/390 ×1  | yes                    | `shots/about-*.png`              | observed; beyond handout list, included by owner decision                |
| R-21   | `pages/admin.html`              | Admin              | Dashboard with demo metrics                   | 1440/768/390 ×1  | yes                    | `shots/admin-*.png`              | observed; metrics are fixtures                                           |
| R-22   | `pages/admin-products.html`     | Admin              | Inventory/product management                  | 1440/768/390 ×1  | yes                    | `shots/admin-products-*.png`     | observed; cost columns have no stack field                               |
| R-23   | `pages/admin-returns.html`      | Admin              | Return queue                                  | 1440/768/390 ×1  | yes                    | `shots/admin-returns-*.png`      | observed; no stack queue                                                 |
| R-24   | `pages/admin-support.html`      | Admin              | Support ticket queue                          | 1440/768/390 ×1  | yes                    | `shots/admin-support-*.png`      | observed; contact inbox exists, ticket portal does not                   |

### Page-family inventory

| Page family                     | Captures included | Shared shell/regions                                                          | First-release target? | Reuse / new layout notes                                                                         |
| ------------------------------- | ----------------- | ----------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------ |
| Storefront landing              | R-01              | Storefront header + hero + trust + categories + offers + story + FAQ + footer | yes                   | Existing `LandingScreen` + landing slots; composition override likely justified                  |
| Catalog                         | R-02              | Header + filter rail (316 px) + 4-col grid                                    | yes                   | Existing `CatalogScreen`; facets limited by current query contract                               |
| PDP                             | R-03, R-04        | Header + breadcrumb + 2-col gallery/buy box + spec grid + reviews             | yes                   | Existing `ProductDetailScreen`, `PdpMediaGallery`, `PdpDetails`, `PdpBuyBox`                     |
| Cart / checkout / order         | R-05, R-06, R-07  | Header + narrow content column + summary panel                                | yes                   | `CheckoutTemplate`, `CartEmptyState`, `OrderConfirmationScreen`; populated checkout not captured |
| Auth                            | R-08              | Centered card, no storefront chrome                                           | yes                   | `AuthTemplate`; exclude demo roles                                                               |
| Account                         | R-09 – R-14       | Header + 256 px account rail + content column                                 | yes (visual only)     | `AccountSurface`; not a pack screen key                                                          |
| Contact / legal / institutional | R-15 – R-20       | Header + prose column + document framing                                      | yes (visual only)     | `ContactContent`, `LegalDocumentPage`, `LegalDocumentView`, `AboutScreen`                        |
| Admin                           | R-21 – R-24       | Header + 256 px admin rail + stat cards + panels                              | yes (visual only)     | `AdminShell`, `AdminTemplate`, `AdminStatCard`; not a pack screen key                            |

## 3. Extraction method and evidence quality

- **How references were rendered/inspected:** static export served over local HTTP, rendered with the repository's Playwright Chromium at the three fixed viewports. `~/Downloads/bune/web/` (the prototype source) was **not** booted: it needs a database and services, and the static export is deterministic.
- **How computed styles were collected:** `getComputedStyle`/`getBoundingClientRect` per representative element, plus `:root` custom-property extraction and class-usage counts. Recorded in `bune-render-2026-12-10/measurements.json`.
- **How images/logos/fonts were inventoried:** asset references counted per page, dimensions read with `sips`, font files and `@font-face` sources read from the compiled CSS, `document.fonts.check("16px Montserrat")` per page.
- **Reference limitations:** client-only behavior (cart mutation, auth, checkout POST) is not exercisable; only default/empty states exist; admin and account show fixture identities and metrics; interactive hover/focus/error states are not captured; 10 px, 15 px, 26 px, and 32 px sizes fall outside the 12-step scale.

Evidence labels below: `Observed` (measured), `Inferred` (likely intent), `Decision` (proposed for approval), `Unknown` (needs input).

## 4. Design-token mapping

Light values are `Observed` from `:root` and computed styles unless noted. Dark values are `Decision` (no dark evidence exists) and were validated with the repository's own `contrastRatio`/`REQUIRED_THEME_CONTRAST_PAIRS`: **light 33/33, dark 33/33**. Exactly 64 required tokens are defined in each mode.

### 4.1 Semantic colors

| Token                 | Light     | Dark      |
| --------------------- | --------- | --------- |
| `surfacePage`         | `#ffffff` | `#0b1020` |
| `surfaceCard`         | `#ffffff` | `#131a2c` |
| `surfaceElevated`     | `#ffffff` | `#172038` |
| `surfaceSunken`       | `#f8fafc` | `#080c17` |
| `surfaceMuted`        | `#f1f5f9` | `#1a2336` |
| `surfaceInverse`      | `#0b1020` | `#f8fafc` |
| `surfaceOverlay`      | `#ffffff` | `#131a2c` |
| `surfaceHover`        | `#f8fafc` | `#172038` |
| `surfaceSelected`     | `#eff6ff` | `#16233f` |
| `surfaceDisabled`     | `#f1f5f9` | `#1a2336` |
| `surfaceNav`          | `#ffffff` | `#0b1020` |
| `fgDefault`           | `#0b1020` | `#f8fafc` |
| `fgMuted`             | `#64748b` | `#94a3b8` |
| `fgSubtle`            | `#94a3b8` | `#64748b` |
| `fgInverse`           | `#ffffff` | `#0b1020` |
| `fgOnBrand`           | `#ffffff` | `#0b1020` |
| `fgOnStatus`          | `#ffffff` | `#0b1020` |
| `fgLink`              | `#2563eb` | `#60a5fa` |
| `fgLinkHover`         | `#1d4ed8` | `#93c5fd` |
| `fgDisabled`          | `#94a3b8` | `#475569` |
| `fgNav`               | `#0b1020` | `#f8fafc` |
| `brandPrimary`        | `#0b1020` | `#f8fafc` |
| `brandPrimaryHover`   | `#1f2937` | `#ffffff` |
| `brandPrimaryActive`  | `#000000` | `#e2e8f0` |
| `brandPrimaryFg`      | `#ffffff` | `#0b1020` |
| `brandAccent`         | `#f59e0b` | `#fbbf24` |
| `brandAccentFg`       | `#0b1020` | `#0b1020` |
| `actionSecondary`     | `#f1f5f9` | `#1a2336` |
| `actionSecondaryFg`   | `#0b1020` | `#f8fafc` |
| `actionGhostHover`    | `#f1f5f9` | `#1a2336` |
| `statusSuccess`       | `#007956` | `#00bb7f` |
| `statusSuccessBg`     | `#ecfdf5` | `#04261d` |
| `statusSuccessBorder` | `#009767` | `#009767` |
| `statusSuccessFg`     | `#007956` | `#6ee7b7` |
| `statusWarning`       | `#b75000` | `#f59e0b` |
| `statusWarningBg`     | `#fffbeb` | `#2a1d05` |
| `statusWarningBorder` | `#b75000` | `#b75000` |
| `statusWarningFg`     | `#953d00` | `#fcd34d` |
| `statusError`         | `#bf000f` | `#f87171` |
| `statusErrorBg`       | `#fef2f2` | `#2b0b10` |
| `statusErrorBorder`   | `#e40014` | `#f87171` |
| `statusErrorFg`       | `#bf000f` | `#fca5a5` |
| `statusInfo`          | `#1447e6` | `#60a5fa` |
| `statusInfoBg`        | `#eff6ff` | `#0b1a33` |
| `statusInfoBorder`    | `#155dfc` | `#60a5fa` |
| `statusInfoFg`        | `#1447e6` | `#93c5fd` |
| `selectionBg`         | `#2563eb` | `#60a5fa` |
| `selectionFg`         | `#ffffff` | `#0b1020` |
| `borderSubtle`        | `#e2e8f0` | `#1f2937` |
| `borderDefault`       | `#737373` | `#737373` |
| `borderStrong`        | `#525252` | `#a3a3a3` |
| `borderInteractive`   | `#2563eb` | `#60a5fa` |
| `borderDisabled`      | `#cbd5e1` | `#334155` |
| `borderInverse`       | `#94a3b8` | `#0b1020` |
| `focusRing`           | `#2563eb` | `#60a5fa` |
| `focusRingOffset`     | `#ffffff` | `#0b1020` |
| `overlayBackdrop`     | `#0b1020` | `#000000` |
| `skeletonBase`        | `#f1f5f9` | `#1a2336` |
| `skeletonHighlight`   | `#f8fafc` | `#243049` |
| `chart1`              | `#2563eb` | `#60a5fa` |
| `chart2`              | `#009767` | `#34d399` |
| `chart3`              | `#f59e0b` | `#fbbf24` |
| `chart4`              | `#e40014` | `#f87171` |
| `chart5`              | `#8d54ff` | `#a78bfa` |

### 4.2 Source-to-token decisions

| Source evidence                                                   | Source value         | Token decision                                | Evidence label      | Reason / validation                                                                                                                                                                                          |
| ----------------------------------------------------------------- | -------------------- | --------------------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--color-brand-ink`, `bg-brand-ink` primary buttons, hero band    | `#0b1020`            | `brandPrimary`, `fgDefault`, `surfaceInverse` | Observed            | Filled actions use ink, not blue. Matches the `minimal-mono` preset pattern (`brandPrimary #171717`). White on ink 18.93:1.                                                                                  |
| `--color-brand-blue`, `text-brand-blue`, `bg-brand-blue/10` chips | `#3b82f6`            | link/emphasis → `fgLink #2563eb`              | Observed + Decision | Raw blue on white is **3.68:1**, below the 4.5 contract for links. Darkened one step; 5.17:1. No product, cart, or checkout CTA uses a blue fill; the only solid blue fill in the captures is the skip link. |
| `--color-brand-gold`, `fill-brand-gold`                           | `#f59e0b`            | `brandAccent`, `brandAccentFg #0b1020`        | Observed + Decision | Only used for rating stars (16 fills on PDP). Ink on gold 8.82:1.                                                                                                                                            |
| `border-neutral-200` hairlines                                    | `#e2e8f0`            | `borderSubtle`                                | Observed            | 1.23:1 on white — cannot be `borderDefault` (needs 3:1). Hairlines belong to the untested subtle role.                                                                                                       |
| Control boundaries                                                | n/a                  | `borderDefault #737373`                       | Decision            | 4.74:1, same approach as existing presets.                                                                                                                                                                   |
| `selection:bg-brand-blue selection:text-white`                    | `#3b82f6` / white    | `selectionBg #2563eb`                         | Observed + Decision | Raw pair is 3.68:1; darkened to 5.17:1.                                                                                                                                                                      |
| Status palette (emerald/amber/red/blue utilities)                 | 50/200/600/700 steps | status quad sets                              | Observed + Decision | Base colors moved to the 700 step so `fgOnStatus` (white) passes on the solid fill; borders use the 600/400 step to pass 3:1 against the tint.                                                               |

### 4.3 Typography

| Token             | Proposed value                                                                                                                                          | Evidence                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `fontSans`        | `Montserrat, "Montserrat Fallback", Arial, Helvetica, sans-serif` — production loads Montserrat via `next/font/google` (400/500/600/700/900 + variable) | Observed (`--font-sans`); Google Fonts availability verified |
| `fontDisplay`     | same as `fontSans`                                                                                                                                      | Observed (single family)                                     |
| `fontMono`        | `ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace`                                                    | Observed                                                     |
| `headingWeight`   | `700`                                                                                                                                                   | Observed (hero/section 700; admin/legal 900)                 |
| `headingTracking` | `-0.02em`                                                                                                                                               | Observed (56 px h1 → `-1.12px`)                              |
| `fontSize`        | `3xs 11 · 2xs 12 · xs 13 · sm 14 · base 16 · lg 18 · xl 20 · 2xl 24 · 3xl 30 · 4xl 36 · 5xl 48 · 6xl 56` (px)                                           | Observed ladder; 10/15/26/32 px are documented 1-offs        |
| `lineHeight`      | `3xs 1.4 · 2xs 1.4 · xs 1.5 · sm 1.45 · base 1.5 · lg 1.55 · xl 1.4 · 2xl 1.35 · 3xl 1.25 · 4xl 1.2 · 5xl 1.1 · 6xl 1.06`                               | Observed (56→59.36, 30→37.5, 24→32, 20→28)                   |
| `fontWeight`      | `regular 400 · medium 500 · semibold 600 · bold 700`                                                                                                    | Observed                                                     |
| `tracking`        | `tight -0.02em · normal 0 · wide 0.025em · wider 0.05em`                                                                                                | Observed + Decision                                          |
| `leading`         | `tight 1.15 · snug 1.3 · normal 1.5 · relaxed 1.65`                                                                                                     | Decision                                                     |
| `proseMaxWidth`   | `68ch`                                                                                                                                                  | Decision (legal prose column measured 862–960 px)            |

### 4.4 Spacing, shape, elevation, motion, layout, geometry

| Family                                           | Proposed values                                                                                                                                                                    | Evidence label                                            | Notes                                                                 |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------- |
| Spacing primitives (`0…24`)                      | 0/4/8/12/16/20/24/32/40/48/64/80/96 px                                                                                                                                             | Observed                                                  | 4 px rhythm                                                           |
| `pageX`                                          | 40 px desktop (16 px mobile, 32 px tablet via container formula)                                                                                                                   | Observed                                                  | `container-bune: min(100%−32px, 1440px)`, `−64px` ≥768, `−80px` ≥1440 |
| `section`                                        | 64 px                                                                                                                                                                              | Observed                                                  | `py-12 lg:py-16`                                                      |
| `stack` / `inline` / `card` / `field`            | 16 / 8 / 16 / 8 px                                                                                                                                                                 | Observed + Decision                                       | Card internals 12–16 px                                               |
| `controlX` / `tableX` / `tableY`                 | 14 / 16 / 12 px                                                                                                                                                                    | Observed + Decision                                       | `px-3.5` on the header search chip                                    |
| `radiusControl` / `radiusCard` / `radiusOverlay` | 12 / 12 / 16 px                                                                                                                                                                    | Observed                                                  | Buttons `rounded-md`; cards 12 px; admin panels `rounded-2xl` 16 px   |
| Radius scale                                     | `none 0 · xs 4 · sm 8 · md 12 · lg 16 · xl 20 · 2xl 24 · full 999`                                                                                                                 | Observed (`:root`) + Decision (`xs`)                      | Source 2xl is 16 px, below xl 20; normalized in the pack              |
| Borders / ring                                   | `1px` control, `1px` hairline, `2px` focus, `2px` offset                                                                                                                           | Observed + Decision                                       | `focus-visible` outline 2 px solid                                    |
| Elevation                                        | `xs 0 1px 3px rgba(11,16,32,.06)` · `sm 0 4px 12px rgba(11,16,32,.08)` · `md 0 12px 28px rgba(11,16,32,.12)` · `lg 0 25px 50px -12px rgba(0,0,0,.25)` · `xl` = md · `overlay` = lg | Observed (`shadow-1/2/3`) + Decision                      | Source has three named shadows                                        |
| Motion                                           | `instant 0ms · fast 150ms · base 200ms · slow 300ms`; `easeStandard cubic-bezier(.4,0,.2,1)`, `easeEmphasized cubic-bezier(.2,0,0,1)`, `easeExit cubic-bezier(.4,0,1,1)`           | Observed (`duration-200`, `transition-colors`) + Decision | Reduced-motion must collapse to 0 ms in components                    |
| Layout                                           | `containerNarrow 768 · containerDefault 1216 · containerWide 1440 · containerFull 100% · gutterX 40 · headerHeight 72` px                                                          | Observed                                                  | Account/admin shell spans 112–1328 (1216); storefront 1360 content    |
| z-index                                          | `sticky 40 · overlay 50 · modal 60 · toast 70`                                                                                                                                     | Observed (40/50) + Decision                               | Header `z-40`, skip link `z-50`                                       |
| Geometry                                         | `controlHeight sm 32 / md 40 / lg 44`; `cardPadding 16`; `tableRowHeight 48`; `badgeHeight 24`; `dialog 400/560/720`; `icon 16/20/24`; `avatar 28/36/44`; `skeletonRadius 8`       | Observed + Decision                                       | Header search chip 32; primary CTA 44; icon button 40                 |

### 4.5 Token contract decision

- **All existing tokens can express the reference?** Yes for the 64 colors and all required families. Two values need interpretation, not extension: link blue must darken to pass contrast, and the source hairline maps to `borderSubtle`.
- **Unsupported values discovered:** 10 px micro-labels, 15 px nav text, 26 px wordmark, 32 px home `h2`; `.bg-surface-subtle` has no definition in the compiled CSS and renders transparent.
- **Proposed handling:** use existing token families with the measured ladder; record 10/15/26/32 px as documented one-offs; never add ignored fields to a preset.
- **Files/spec/tests that change if the contract expands:** none proposed at this gate.
- **Approval:** approved 2026-12-10 (§9.2).

## 5. Layout and responsive specification

Measured at the three fixed viewports. "Container" is `.container-bune`; gutters are 16/32/40 px for mobile/tablet/desktop.

| Region          | Desktop 1440                                                                                                                                       | Tablet 768                                            | Mobile 390                                                                                      | Source refs | Implementation owner                                  |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------- | ----------------------------------------------------- |
| Shared header   | 73 px total (72 + 1 px border), sticky `top:0`, white `#fff`, `z-40`, 1360 content; nav centered absolute; search `280–340 px`; 40 px icon buttons | same height, nav hidden below `lg`, hamburger appears | same height; action cluster renders **407 px wide** → 17 px horizontal overflow (source defect) | R-01…R-24   | `Header` slot / `SiteHeader` route owner              |
| Hero            | 566 px, ink `#0b1020`, 2-col grid with 48 gap (copy column 576), h1 56/700 lh 59.4 ls −1.12, image right                                           | content stacks or narrows per `lg` breakpoint         | 1 col, h1 36/700 lh 38.2, image below/cropped                                                   | R-01        | `HeroSection` slot + `LandingScreen`                  |
| Trust strip     | 93 px, white, `border-b` hairline, 4 items                                                                                                         | 2×2 or scroll (not captured)                          | stacks                                                                                          | R-01        | `TrustStrip` slot                                     |
| Category grid   | 6 tiles, 2/3/6 columns by breakpoint, 16 gap                                                                                                       | 3 cols                                                | 2 cols                                                                                          | R-01        | `FeaturedCategories` slot                             |
| Featured offers | 4 tiles desktop, 2 mobile, `gap-px` on hairlines, 733 px section                                                                                   | 2–4                                                   | 2                                                                                               | R-01        | `FeaturedGrid` slot                                   |
| Catalog         | 316 px filter rail + 4-col grid, 24 gap, cards 235×464                                                                                             | 2–3 cols                                              | 1 col, 358 px                                                                                   | R-02        | `CatalogScreen`                                       |
| PDP             | 2-col 656/656 with 48 gap; spec grid 3×208; h1 30/700                                                                                              | 1 col below `lg`                                      | 1 col, h1 24/700, gallery 358                                                                   | R-03/04     | `ProductDetailScreen`, `PdpMediaGallery`, `PdpBuyBox` |
| Cart / checkout | narrow column, empty guard, summary panel                                                                                                          | narrows                                               | 358                                                                                             | R-05/06     | `CheckoutTemplate`, `CartEmptyState`                  |
| Order result    | item/summary composition, h1 36/700, 16 px gaps, content 308 at mobile                                                                             | stacks                                                | stacks                                                                                          | R-07        | `OrderConfirmationScreen`                             |
| Account         | 256 px rail (`w-64`) + 862 content inside 1216 shell; 4 stat cards 220/16 gap                                                                      | rail stacks above content                             | full-width stacked nav                                                                          | R-09…R-14   | `AccountSurface` (not a pack key)                     |
| Admin           | 256 px rail + content; 4 stat cards 220/16; 2×427 panels 24 gap, `p-6`, radius 16                                                                  | rail stacks                                           | stacked, 308 panels                                                                             | R-21…R-24   | `AdminShell`/`AdminTemplate` (not a pack key)         |
| Footer          | 5 columns × 240, 40 gap, 574 px total; ink headings 12/700                                                                                         | 2–3 cols                                              | 1 col, 1207 px                                                                                  | all         | `Footer` slot (statutory block stays outside)         |

- **Content max widths and gutters:** 1440 max with 40 px gutters (desktop), 32 px (≥768), 16 px (mobile); account/admin shell 1216.
- **Breakpoints evidenced:** source uses Tailwind defaults — `sm 640`, `md 768`, `lg 1024`, `xl 1280`, `2xl 1536`. Application breakpoints remain authoritative where they differ.
- **Image ratios / focal points:** hero and editorial images are 3:2 (1536×1024); library images 3:2 (1200×800); product cards crop to a square media area with `object-cover`, no per-image focal point supplied (`Inferred` from card markup).
- **Responsive behavior not visible:** mobile menu open state, filter drawer, sticky PDP buy box, table→card collapse in account/admin. These are `Unknown`; implement with existing component contracts (§6), not by invention.

## 6. Component and interaction recipes

| UI element/region      | Existing component/slot                                                                               | Reuse / extend / new | Visual recipe                                                                                                                                  | States observed                            | States not captured                      | A11y notes                                                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------------------------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Header                 | `Header` slot, `SiteHeader`, `SearchField`, `IconButton`, `CartDrawer`                                | reuse                | white, 72 px, 1 px `borderSubtle`, sticky `z-40`; nav 13–14/600; icon buttons 40 px                                                            | default, hover text blue (class only)      | menu open, search focus, scrolled shadow | skip link is the first focusable element and uses the blue accent fill (`#3b82f6` in source; theme uses `selectionBg`/`bg-brand-primary` per component contract); keep landmark order |
| Primary action         | `Button` (`primary`)                                                                                  | reuse                | `brandPrimary` fill, `brandPrimaryFg`, radius 12, height 44, 14/600, hover `#1f2937`, active `#000`, disabled `surfaceDisabled` + `fgDisabled` | default, hover, active, disabled (classes) | loading, focus-visible                   | 44 px target; visible focus ring 2 px                                                                                                                                                 |
| Secondary action       | `Button` (`secondary`/`outline`)                                                                      | reuse                | `actionSecondary` fill or white + `borderDefault`, radius 12                                                                                   | default                                    | hover/pressed                            | do not rely on color alone                                                                                                                                                            |
| Micro pill / chip      | `Badge`                                                                                               | reuse                | radius 999, height 24, 11–12/600, `brandPrimary` or tint                                                                                       | default                                    | selected                                 | text must remain ≥4.5                                                                                                                                                                 |
| Product card           | `ProductCard`, `ProductCardSlot`, `PriceBlock`, `Money`                                               | reuse                | white card, radius 12, 1 px `borderSubtle`, `shadowXs`, media square, title 14/600, price 16–20/700, ink CTA 44 px                             | default, hover shadow (class)              | out-of-stock, sale, loading skeleton     | whole-card link must not swallow the add button; price is not color-only                                                                                                              |
| Catalog grid + filters | `CatalogScreen`, `Select`, `SearchField`, `PaginationBar`, `EmptyState`                               | reuse                | 4-col 24 gap, 316 px rail, hairline dividers                                                                                                   | default, empty                             | filter-applied, loading                  | facet labels must be real inputs                                                                                                                                                      |
| PDP gallery            | `PdpMediaGallery`, `PdpDetails`, `PdpBuyBox`, `QuantityStepper`                                       | reuse                | 2-col 656/48; media 1:1; spec 3-col; rating stars `brandAccent`                                                                                | default                                    | zoom, gallery change, sticky buy box     | alt text required per image; stars need a text rating                                                                                                                                 |
| Cart / checkout        | `CartDrawer`, `CartEmptyState`, `CheckoutTemplate`, `ConsentCheckbox`                                 | reuse                | narrow column, summarized totals, ink CTA                                                                                                      | empty                                      | populated, validation error, payment     | consent/terms stay outside theme override                                                                                                                                             |
| Order confirmation     | `OrderConfirmationScreen`                                                                             | reuse                | summary panel, status badge, item list                                                                                                         | populated (fixture)                        | loading, denied access                   | authorization unchanged                                                                                                                                                               |
| Auth                   | `AuthTemplate`, `Field`, `Input`, `Alert`                                                             | reuse                | centered card, 8 px grid, h1 24/900                                                                                                            | default                                    | error, locked, MFA                       | exclude demo role shortcuts                                                                                                                                                           |
| Account shell          | `AccountSurface`, `AccountOrderList`, `AccountSecurityPanel`                                          | reuse (tokens only)  | 256 px rail, 14/600 nav, content 862                                                                                                           | default                                    | empty, loading, error                    | not a pack screen key; nav must not link nonexistent routes                                                                                                                           |
| Contact                | `ContactContent`, `Field`, `Textarea`, `Alert`                                                        | reuse                | 2-col intro + form, h1 48/900                                                                                                                  | default                                    | success, validation error                | consent + rate-limit messaging unchanged                                                                                                                                              |
| Legal pages            | `LegalDocumentPage`, `LegalDocumentView`, `LegalPageLayout`, `StatutoryIdentity`                      | reuse                | prose 68ch, h1 36/900, TOC aside                                                                                                               | default                                    | draft/integrity warning                  | governed content only; statutory block outside override                                                                                                                               |
| Admin shell            | `AdminShell`, `AdminTemplate`, `AdminStatCard`, `AdminDataTable`, `AdminFilterBar`, `AdminEmptyState` | reuse (tokens only)  | 256 px rail, 220 px stat cards, 427 px panels, `p-6`, radius 16                                                                                | default                                    | loading, empty, forbidden                | role boundaries unchanged; no cost/margin fields                                                                                                                                      |
| Footer                 | `Footer`, `StatutoryIdentity`                                                                         | reuse (careful)      | 5 columns, ink headings 12/700, legal line 11/400                                                                                              | default                                    | —                                        | mandatory MX identity renders outside the override                                                                                                                                    |

### State matrix

| Component      | Default                    | Hover                  | Focus-visible             | Selected/expanded | Disabled                         | Loading               | Error/empty             | Reduced motion          | Evidence                          |
| -------------- | -------------------------- | ---------------------- | ------------------------- | ----------------- | -------------------------------- | --------------------- | ----------------------- | ----------------------- | --------------------------------- |
| Primary button | ink fill                   | `#1f2937`              | 2 px `focusRing` + offset | active `#000`     | `surfaceDisabled` + `fgDisabled` | `Spinner`, label held | n/a                     | transitions → 0 ms      | class evidence + app contract     |
| Input / select | white, 1 px `borderSubtle` | border `borderDefault` | `focusRing`               | `surfaceSelected` | `surfaceDisabled`                | skeleton              | `statusError` + message | n/a                     | app contract; source not captured |
| Product card   | white, hairline, shadow xs | shadow sm (class)      | ring on link              | n/a               | stock 0 → disabled CTA           | skeleton card         | empty state             | hover shadow suppressed | class evidence                    |
| Nav link       | 13/600 ink                 | blue text              | focus ring                | blue + underline  | n/a                              | n/a                   | n/a                     | n/a                     | class evidence                    |
| Badge          | tint + fg                  | n/a                    | n/a                       | n/a               | n/a                              | n/a                   | status variants         | n/a                     | token contract                    |
| FAQ accordion  | collapsed                  | heading hover          | ring                      | expanded          | n/a                              | n/a                   | empty                   | instant expand          | `Not comparable`                  |
| Cart drawer    | closed                     | item hover             | trap + ring               | open              | n/a                              | n/a                   | empty                   | slide disabled          | `Not comparable`                  |

Reference states absent from the captures are marked `Not comparable`; behavior comes from the application's existing accessibility and component contracts.

## 7. Asset and font register

| Asset ID | Source/reference occurrence               | Role                     | Dimensions      | Approved final file                                              | Format / optimized size     | Alt / decorative     | Rights                                      | Status                                |
| -------- | ----------------------------------------- | ------------------------ | --------------- | ---------------------------------------------------------------- | --------------------------- | -------------------- | ------------------------------------------- | ------------------------------------- |
| A-01     | `assets/images/hero-tv-cinematic.jpg`     | Hero / editorial         | 1536×1024       | pending optimization                                             | JPEG, 3:2                   | contextual           | owner-confirmed provenance                  | approved (rights), needs optimization |
| A-02     | `assets/images/tv-85-miniled.jpg`         | Hero / PDP media         | 1536×1024       | pending                                                          | JPEG, 3:2                   | product alt required | owner-confirmed provenance                  | approved (rights), needs optimization |
| A-03     | `assets/images/session-calibration.jpg`   | Unused in captures       | 1536×1024       | omit                                                             | —                           | decorative           | owner-confirmed provenance                  | unused                                |
| A-04     | `library/pexels-5202925-…jpg`             | Editorial / category     | 1200×800        | pending                                                          | JPEG, 3:2                   | contextual           | Pexels license                              | approved                              |
| A-05     | `library/pexels-7031762-…jpg`             | Editorial                | 1200×800        | pending                                                          | JPEG                        | contextual           | Pexels license                              | approved                              |
| A-06     | `library/pexels-6487954-…jpg`             | Editorial                | 1200×800        | pending                                                          | JPEG                        | contextual           | Pexels license                              | approved                              |
| A-07     | `library/pexels-28850990-…jpg`            | Editorial                | 1200×800        | pending                                                          | JPEG                        | contextual           | Pexels license                              | approved                              |
| A-08     | `library/pexels-13348768-…jpg`            | Editorial                | 1200×800        | pending                                                          | JPEG                        | contextual           | Pexels license                              | approved                              |
| A-09     | `library/pexels-7587782-…jpg`             | Editorial                | 1200×800        | pending                                                          | JPEG                        | contextual           | Pexels license                              | approved                              |
| A-10     | `library/pexels-28549934-…jpg`            | Editorial                | 1200×800        | pending                                                          | JPEG                        | contextual           | Pexels license                              | approved                              |
| F-01     | Reference bundle ships 5 Montserrat WOFF2 | Montserrat (all weights) | 10.6–68.2 KB    | `next/font/google` `Montserrat`                                  | WOFF2, self-hosted at build | —                    | SIL OFL-1.1 (Google Fonts `ofl/montserrat`) | approved — production source          |
| F-02     | Bundled WOFF2 files                       | Reference evidence only  | 10,620–68,224 B | not shipped                                                      | —                           | —                    | OFL-1.1                                     | reference only                        |
| L-01     | Logo (wordmark "Bune.mx" + blue mark)     | Brand                    | inline SVG      | text wordmark from `brandConfig.name` until a vector is supplied | —                           | text alternative     | owner                                       | accepted: no mark invented            |

- **Fonts supplied:** the capture bundle ships five Montserrat WOFF2 files (reference evidence). Production uses `next/font/google` → `Montserrat`, which downloads and self-hosts the files at build time. Verified: `next@16.5.1` metadata exposes weights `100–900` + `variable`, styles `normal/italic`, subsets `latin`/`latin-ext`; the Google Fonts CSS API returns WOFF2.
- **License:** SIL OFL-1.1 (`google/fonts` → `ofl/montserrat/METADATA.pb`: `license: "OFL"`, variable `Montserrat[wght].ttf`). Redistribution keeps the upstream copyright notice and full license text at `public/fonts/montserrat/OFL.txt`, as OFL-1.1 requires.
- **Fallback decision:** `Arial, Helvetica, sans-serif` after Montserrat, matching the source stack.
- **CSP implications:** none. `next/font` emits same-origin `/_next/static/media` URLs; there is no runtime request to `fonts.googleapis.com` and no policy relaxation.
- **Comparison caveat:** `next/font` also emits a metric-adjusted fallback (the source itself names `Montserrat Fallback`). First-paint text metrics can differ during swap; comparisons use the settled, Montserrat-loaded render.
- **Source assets retained outside Git:** reference bundle and captures stay in `~/Downloads/bune/`; nothing is committed.

## 8. Current-stack fit and implementation plan

| Approved visual requirement                      | Supported as-is? | Existing token/component/route                   | Extension required                             | New presentation work / owner           |
| ------------------------------------------------ | ---------------- | ------------------------------------------------ | ---------------------------------------------- | --------------------------------------- |
| Ink hero with 2-col copy/image and pill badge    | yes              | `LandingScreen`, `HeroSection` slot              | no                                             | slot override                           |
| 4-tile offer grid on hairline seams, 2-up mobile | partial          | `FeaturedGrid` slot                              | no                                             | slot override; real products only       |
| 6-tile category grid                             | yes              | `FeaturedCategories` slot                        | no                                             | slot override                           |
| Trust strip with 4 claims                        | partial          | `TrustStrip` slot                                | no                                             | copy must be approved, not capture text |
| Blue text links / amber ratings                  | yes              | `fgLink`, `brandAccent`                          | no                                             | tokens                                  |
| 4-up catalog with 316 px filter rail             | partial          | `CatalogScreen`, `Select`, `PaginationBar`       | brand/size/price facets need data contract     | gap recorded (§8.2)                     |
| 2-col PDP with spec grid                         | yes              | `ProductDetailScreen`, `PdpBuyBox`, `PdpDetails` | no                                             | tokens + slot                           |
| Empty cart / empty checkout guards               | yes              | `CartEmptyState`, `CheckoutTemplate`             | no                                             | tokens                                  |
| Order result with status badge                   | yes              | `OrderConfirmationScreen`                        | no                                             | tokens; no carrier timeline             |
| Account rail + stat cards                        | partial          | `AccountSurface`                                 | composition via surface contract, not pack key | assess after token pass                 |
| Admin rail + stat cards + panels                 | partial          | `AdminShell`, `AdminTemplate`                    | composition via surface contract, not pack key | assess after token pass                 |
| Legal prose with TOC                             | yes              | `LegalDocumentPage`, `LegalDocumentView`         | no                                             | tokens only                             |
| Footer 5-column                                  | yes              | `Footer` slot                                    | no                                             | keep statutory block outside            |

### 8.1 New capability candidates (evaluate separately; not inferred requirements)

| Candidate                                             | Current-stack finding                                       | Upstream proposal? | Downstream option           | Status       |
| ----------------------------------------------------- | ----------------------------------------------------------- | ------------------ | --------------------------- | ------------ |
| Returns / warranty lifecycle (R-11, R-23)             | No RMA/eligibility/inspection/refund workflow               | undecided          | downstream-owned, high risk | not approved |
| Tracking / delivery estimate / manoeuvre (R-03, R-07) | Orders store addresses and status; no carrier events        | undecided          | provider-specific           | not approved |
| SAT/CFDI profile + invoice files (R-12)               | No fiscal-profile or issuance subsystem                     | undecided          | finance-owned               | not approved |
| Installments / MSI disclosure (R-03)                  | Provider-dependent; no eligibility model                    | undecided          | payments-owned              | not approved |
| Customer ticket portal (R-13, R-24)                   | Contact inbox supports staff replies; no customer thread    | undecided          | extend contact domain       | not approved |
| Account ARCO self-service (R-14)                      | Privacy services + admin queue exist; account screen absent | undecided          | privacy-owned               | not approved |
| Brand/size/price facets (R-02)                        | Attributes/filters exist; facets limited                    | undecided          | catalog-owned               | not approved |
| Reviews/ratings (R-03)                                | Static fixtures only; no review model                       | undecided          | catalog-owned               | not approved |
| Sale price / merchandising badges                     | `compareAtPriceInCents` exists (ISS-113); ranking does not  | undecided          | catalog/pricing-owned       | not approved |
| Cost/margin fields (R-22)                             | Price-only variant schema; collaborator opacity required    | undecided          | finance + security          | not approved |

Legal pages, disclosures, privacy/retention and regulatory wording remain governed by the stack and approved content. None of the above is implemented in the theme patch.

### 8.2 Proposed theme pack

- **Pack ID / preset ID:** `bune-retail`.
- **Slots to override (proposed, confirm at gate):** `HeroSection`, `FeaturedCategories`, `TrustStrip`, `FeaturedGrid`, `ProductCard`. `Header`/`Footer` are deliberately **not** overridden initially, because the statutory identity block and locale/policy link catalog must stay stack-owned; revisit only if token styling proves insufficient.
- **CommerceScreensPack overrides:** `LandingScreen` is the likely first screen override if slot composition cannot express the hero/category/offer sequence. `CatalogScreen` only if the filter rail cannot be expressed by the existing catalog surface.
- **Existing components to reuse:** all §6 entries; no new component is proposed at this gate.
- **New components/tokens proposed:** none. The 64-color set, type, spacing, shape, elevation, motion, layout and geometry families express the reference.
- **Routes/data/behavior intentionally unchanged:** all routing, catalog queries, cart, checkout/payment, consent, order access, account authorization, admin permissions, legal documents.

## 9. Visual comparison and fidelity sign-off

Capture the implementation with the same harness (Chromium, `es-MX`, 1440×900 / 768×1024 / 390×844, scale 1, light, reduced-motion off) against deterministic fixtures, then compare side-by-side and with overlays. Pixel scores are diagnostic only.

| Ref ID  | Implementation route              | Viewport     | Main mismatch                | Resolution          | Remaining deviation              | Reviewer |
| ------- | --------------------------------- | ------------ | ---------------------------- | ------------------- | -------------------------------- | -------- |
| R-01    | `/{locale}`                       | 1440/768/390 | pending                      | —                   | —                                | pending  |
| R-02    | `/{locale}/catalog`               | 1440/768/390 | pending                      | —                   | —                                | pending  |
| R-03/04 | `/{locale}/products/[slug]`       | 1440/768/390 | pending                      | —                   | —                                | pending  |
| R-05/06 | `/{locale}/cart`, `/checkout`     | 1440/768/390 | source only has empty states | style actual states | populated state non-comparable   | pending  |
| R-07    | `/{locale}/orders/[orderNumber]`  | 1440/768/390 | pending                      | —                   | no carrier timeline              | pending  |
| R-08    | `/{locale}/login`                 | 1440/768/390 | demo roles excluded          | app contract        | intentional                      | pending  |
| R-09…14 | `/{locale}/account`               | 1440/768/390 | unsupported sections         | tokens only         | returns/invoice/tickets are gaps | pending  |
| R-15…20 | `/{locale}/contact`, legal routes | 1440/768/390 | governed copy differs        | stack content       | intentional                      | pending  |
| R-21…24 | `/{locale}/admin`                 | 1440/768/390 | demo metrics, no queues      | real data only      | queues are gaps                  | pending  |

### 9.1 Resolved inputs and accepted limits

1. **Logo vector — accepted.** The header renders the configured wordmark (`brandConfig.name`) until an approved SVG is supplied. No mark is invented, and adding the vector later does not change the spec.
2. **Montserrat license — resolved.** Montserrat is SIL OFL-1.1 on Google Fonts and is available through `next/font/google` with weights 400–900; production self-hosts at build time (see §7).
3. **Optimized asset output — accepted as an implementation task.** WebP/AVIF derivatives and focal crops are part of the asset build, not a design blocker. Originals stay in the reference bundle.
4. **Persistent evidence location — approved.** `~/Downloads/bune/bune-render-2026-12-10/` holds the 72 captures, `measurements.json`, and `probe.js`; the harness is re-runnable against `bune-static-pages`.
5. **Dark mode — approved.** All dark values are derived (`Decision`) and validated: 33/33 contrast pairs.
6. **Fidelity limits — accepted.** Empty-only cart/checkout, fixture admin/account data, no interactive reference states, and the source's own 17 px mobile header overflow (not reproduced).

Remaining non-blocking input: approved logo SVG and optimized image derivatives.

### 9.2 Sign-off checklist

- [x] Every supplied capture is in the coverage matrix and grouped into a family.
- [x] Rendered at all three fixed viewports; measurements and font/image load recorded.
- [x] All 64 required semantic colors have light and dark values; 33/33 contrast pairs pass in both modes.
- [x] Typography, spacing, shape, elevation, motion, layout and geometry mapped with evidence labels.
- [x] Responsive behavior measured where evidence exists; unobserved behavior labeled `Unknown`.
- [x] Asset and font register with rights and status.
- [x] Component/slot/screen reuse documented; no new component or token contract proposed.
- [x] Design owner has reviewed the palettes, dark mode, type scale one-offs, and asset choices.
- [x] Deviations in §9.1 are accepted or resolved.
- [x] Pack implementation authorized.

**Final status:** `Approved with documented decisions`
**Design approver and date:** Repo owner — 2026-12-10

## 10. Implementation record (2026-12-10)

**Status:** `Implemented, visual comparison pending`.

### 10.1 Shipped

| Artifact         | Path                                                                             | Notes                                                                                                                                        |
| ---------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme pack       | `src/themes/packs/bune-retail/index.tsx`                                         | Preset + `HeroSection` override, annotated `satisfies ThemePreset` / `: ThemePack`                                                           |
| Registration     | `src/themes/preset-catalog.ts`, `src/themes/types.ts`, `src/themes/activate.ts`  | Preset catalog, cookie allowlist (`BUNDLED_THEME_OPTIONS`), pack map                                                                         |
| Generated CSS    | `src/themes/generated/themes.css`                                                | 92,088 bytes / 10,522 bytes gzip                                                                                                             |
| Fonts            | `public/fonts/montserrat/montserrat-{400,500,600,700,900}.woff2`                 | Latin subset, SIL OFL 1.1; `@font-face` in `src/app/globals.css`                                                                             |
| Hero asset       | `public/images/theme/bune/hero-tv-cinematic.jpg`                                 | 1536×1024, rights cleared by owner                                                                                                           |
| Config           | `src/config/theme.ts`                                                            | Pack documented; default preset unchanged                                                                                                    |
| Responsive shell | `src/components/layout/header.tsx`, `src/components/account/account-popover.tsx` | Nav at `lg` with a tighter gap, 16 px mobile gutters, icon-only cart below `sm` and sign-in below `xl`; fixes a pre-existing 132 px overflow |
| Grid card shrink | `src/app/[locale]/page.tsx`                                                      | `min-w-0` on the card/title and `shrink-0` on the price; stops a 2 px price overflow at 1024 px with wider fallback fonts                    |

### 10.2 Deviations from the proposed pack

- **Slot scope reduced to `HeroSection`.** `ProductCard`, `FeaturedGrid`, `FeaturedCategories`,
  and `TrustStrip` already consume semantic tokens, so the preset restyles them without overrides.
  Overriding them would re-implement registered components (design-system spec §4.10), which the
  import prompt forbids. `Header` and `Footer` remain unoverridden so the statutory identity block and
  policy-link catalog stay stack-owned.
- **No screen pack.** The default `LandingScreen` composition already renders the hero, featured grid,
  categories, trust strip, story, FAQ, and newsletter in the captured order; a screen override adds
  risk without a demonstrated need. Revisit only if the screenshot comparison shows a composition gap.
- **Default preset unchanged.** `activeTheme` remains `minimal-mono`; the pack activates with
  `THEME_PACKS=bune-retail` (or by naming it in `activeThemeConfig.themePacks`). That value also selects
  the default preset, but `getActiveThemePreset()` returns the **first** named pack that declares a
  preset, so `bune-retail` must come before any other preset-bearing pack (for example
  `atelier-sample`) in the list to become the default. This avoids silently rewriting existing
  default-theme tests and snapshots.
- **Assets.** Only the hero image ships; the Pexels editorial/category set and optimized WebP/AVIF
  derivatives are deferred until the landing composition needs them.
- **Logo.** The header keeps the configured wordmark; no vector was supplied.

### 10.3 Verification

| Command                                                          | Result                                                                                                                                                                                                                                               |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run theme:import -- src/themes/packs/bune-retail/index.tsx` | VALID (preset + 1 slot)                                                                                                                                                                                                                              |
| `npm run theme:css`                                              | wrote 92,088 bytes / 10,522 bytes gzip                                                                                                                                                                                                               |
| `npm run theme:check`                                            | current                                                                                                                                                                                                                                              |
| `npm run typecheck`                                              | pass                                                                                                                                                                                                                                                 |
| `npm run lint`                                                   | pass                                                                                                                                                                                                                                                 |
| `npm run audit:design-system -- --error`                         | `newErrors=0`                                                                                                                                                                                                                                        |
| `npm run catalog:check`                                          | OK                                                                                                                                                                                                                                                   |
| `tests/unit/design-tokens.test.ts`                               | 342 pass (includes `bune-retail` in both modes)                                                                                                                                                                                                      |
| `tests/unit/theme-pack.test.ts`                                  | 3 pass                                                                                                                                                                                                                                               |
| `tests/unit/theme-activation.test.ts`                            | 3 pass                                                                                                                                                                                                                                               |
| `npm run build`                                                  | pass (next/image + `public/` assets compile and prerender)                                                                                                                                                                                           |
| `THEME_PACKS=bune-retail` activation probe                       | activated `bune-retail`, preset resolved, hero slot registered                                                                                                                                                                                       |
| Runtime probe at `/es-MX` (1440×900)                             | `data-theme="bune-retail"`, `data-mode="light"`; Montserrat loaded; hero `rgb(11,16,32)` on `rgb(255,255,255)`; h1 56 px/700, ls −1.12 px; CTA white on ink, 12 px radius; hero image served through `/_next/image` at 720×480; **0 console errors** |
| `storefront.spec` “inside the viewport” (390/768/1024/1280)      | pass — no horizontal overflow on `/es-MX` and `/es-MX/catalog`                                                                                                                                                                                       |

Not yet run: `npm run verify` end-to-end, browser screenshot comparison, and the full E2E suite. The
verify run passed gates 1–3 (typecheck, lint, catalog, design-system audit, theme freshness, 342-token
unit suite) and stopped at integration on two unrelated legal-suite timeouts (`legal-bootstrap` 20 s,
`legal-release` 90 s child kill); `legal-bootstrap` passes alone. No visual-fidelity claim is made until
§9's matrix is reviewed; status stays `Implemented, visual comparison pending`.

### 10.4 Content note

Hero copy comes from the route's message catalog (`Home.*`), not from the capture. The current fork
catalog still renders the starter headline; aligning it to Bune's approved marketing copy is a content
task, not a theme change, and is deliberately not done here. The capture's "Benu" spelling is not
imported anywhere.

## 11. New storefront references (2026-12-11)

**Observed.** Three owner-supplied 1024×1536 PNGs (S1–S3, Spanish, light appearance) and one
1024×1024 design board (S4). These IDs are distinct from R-01…R-24. The
[storefront plan](./BUNE-RETAIL-STOREFRONT-PLAN.md) contains the comparison, delivery sequence and
acceptance checks. See §11.3 for local results, not production or approval.

**Decision.** Use the images for hierarchy, proportions, tone and spacing, never as a list of menu
entries, site features or facts. The owner's corrections supersede the pictured examples. Apply the
shared design globally. Lite features one selected product or the highest-saving offer, using live
catalog details. No carousel or category banner in Lite. Only after production verification, the
[proposed banner editor](./BUNE-RETAIL-STOREFRONT-PLAN.md#reusable-banner-editor) should support
multiple banners. Show at most one after the products; use electronics for the first comparison, not
as a restriction on the tool. Omit the fashion tile and its column. Use real site sources for
assurances and contact details. Keep the site's navigation, feature gates, consent and legal
content. S4 is not a new token schema or a fourth page.

| ID  | Attachment    | Existing route              | Visible state                                                                        | Relationship to original set                                        |
| --- | ------------- | --------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------- |
| S1  | `image-1.png` | `/{locale}`                 | Headphones, four stocked cards, two category banners, collapsed FAQ, newsletter      | Priority over the R-01 ink TV composition for this iteration        |
| S2  | `image-2.png` | `/{locale}/products/[slug]` | Smart TV, first image selected, sale, quantity 1, description visible, related cards | New PDP direction for R-03/04; not a new SKU or reviews requirement |
| S3  | `image-3.png` | `/{locale}/contact`         | Blank form, checked privacy box, support cards, collapsed FAQ                        | New R-15 direction; the checkbox is a pictured state, not a default |
| S4  | Design board  | Shared system               | Palette, type, spacing, controls, cards, trust, FAQ and brand examples               | Map to repository roles, not prescribed values, features or content |

Attachment SHA-256 (in order):

```text
S1  396aebc9f6666e103b45ce56bfe57beb0a4131eaab353e0f8750008110f10129
S2  d31f4d34d76be13f555515e4bb53603ad22111f764b33ee09b564f271e596c4b
S3  5ff22c20cf511ce03698bbaf70d604f3a18a9ef6e3db8d156569fd914e2c9304
S4  adbd3189c5874bc6ef66dcfad149ace38a5e0ead2ba6e4a0262c6e3fa83919a2
```

**Unknown.** Source viewport, scale, font, exact CSS, original layered art, usage rights for embedded
assets, other breakpoints and interaction states. The four bitmaps were inspected directly, not
rendered as websites. Originals and browser probes were in temporary analysis storage, not committed.
Before sign-off, archive the originals and dated app captures with the owner in approved design storage
and record the durable location here. The §9.1 archive covers the old references only.

### 11.1 Rendered baseline, not a match

**Observed at `77ba4d5`.** Production Next build and fresh server with `THEME_PACKS=bune-retail`,
Chromium 158.0.8127.0, DPR 1, `es-MX`, `light` / `comfortable`, motion `no-preference`, signed out,
“Solo Esenciales”, standard local sample data (three products). Waited for streamed content and
`document.fonts.ready`, then recorded full-page captures, element bounds and document dimensions.
All 12 route/viewport visits returned HTTP 200 with Bune active and no horizontal document overflow.
Heights are CSS pixels, not goals. The seeded hoodie is a layout probe, not a TV comparison fixture.

| Route                                    | 1024×1536 | 1440×900 | 768×1024 | 390×844 |
| ---------------------------------------- | --------: | -------: | -------: | ------: |
| `/es-MX`                                 |      4099 |     3982 |     4958 |    6274 |
| `/es-MX/products/minimalist-wool-hoodie` |      1561 |     1417 |     1592 |    2371 |
| `/es-MX/contact`                         |      1536 |     1403 |     1717 |    2478 |

**Corrections to assumptions from §10.** At 1024 px, a second inspection of these routes and
`/es-MX/catalog` found three issues that affect the plan:

- **Rendered type:** `document.fonts.check` passed but Chromium's `CSS.getPlatformFontsForNode` on
  the home `h1` reported 35 glyphs from DejaVu Sans Bold and only 2 from the custom face. In each
  `public/fonts/montserrat/*.woff2`, `fontTools.ttLib.TTFont(...).getBestCmap()` contains just `A`
  among the 52 ASCII letters and no ASCII digits. The §10.1 “Latin subset” description is not true
  of the files inspected. Font loading alone does not prove Spanish or English coverage.
- **Media:** `getComputedStyle(...).aspectRatio` was `auto` for `aspect-4/3` on home, catalog and
  PDP, versus `3 / 2` for the hero's `aspect-[3/2]`. The first home placeholder measured 180×32;
  the PDP's 540×61 container ended at y=218 while its badge reached y=230 under `overflow-hidden`.
  This is distinct from the absence of product images in the seed.
- **Consent:** both forms rendered an unchecked, required `input[name=consent]`. Both privacy links
  had a containing `label` for that input, contrary to the documented `ConsentCheckbox` contract.
  This is a DOM finding, **not** a claim that following a link granted consent. Verify the structure
  and the keyboard/pointer behavior independently.

### 11.2 Design board and role mapping

**Observed.** S4 pairs cobalt and ink actions on white and tinted surfaces. It shows compact type,
uppercase eyebrows, rounded media wells, pill badges, understated borders, soft shadows, labeled
fields and an active underline. The accompanying CSS notes are approximate. Colored chips, stars,
ratings, logos, checked controls, menu items and example cards are specimens, not store data.

**Pre-Lite proposal, superseded where noted in §11.3.** Start with the [Bune preset](../../src/themes/packs/bune-retail/index.tsx),
[typed contract](../../src/themes/types.ts), [Tailwind mappings](../../tailwind.config.ts) and
[component catalog](../specs/COMPONENT-CATALOG.md). These are changes to the active system in both
locales, not page-local overrides. Values in this table are comparison inputs, not TSX literals.

| Reference intent                                                                 | Existing roles and implementation direction                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| White canvas, ink text, pale blue selected states, inset media and inverse bands | `surfacePage`, `surfaceCard`, `surfaceNav`/`fgNav`, `surfaceSelected`, `surfaceSunken`, `surfaceInverse`/`fgInverse`. Use `fgDefault` over tints unless measured. Use `borderSubtle` only for decoration, `borderDefault`/`borderInteractive` for controls.                                                                                 |
| Cobalt, ink and outline actions                                                  | Retain `brandPrimary`/`fgOnBrand` for the ink action in light mode. Reassign Bune's current amber `brandAccent`/`brandAccentFg` pair to cobalt/white in light and light blue/ink in dark. Extend `Button` variants, not page classes. Keep `fgLink`/`fgLinkHover` and an underline for active links.                                        |
| Stock, warnings, errors and information                                          | Use `Badge` and the matching `status*Bg`, `status*Fg` and `status*Border` sets with text. Never infer a sale, ranking, provider or stock state from a swatch.                                                                                                                                                                               |
| Inter / Plus Jakarta Sans reference, 11–56 px hierarchy                          | Use the approved local `fontSans`/`fontDisplay` after the glyph repair in §11.1. Map tracked uppercase labels to `3xs`/`2xs`, body to `sm`/`base`, product names to `base`/`lg`, section headings to `2xl`/`3xl`, display to `4xl`–`6xl`. Use `Money` for tabular localized minor units. A font-family change needs approval and licensing. |
| 4–80 px spacing and roughly 1280 px content                                      | Use existing spacing steps 1, 2, 3, 4, 5, 6, 8, 10, 12, 16 and 20. Try `max-w-page` (1440 outer) with 80 px wide gutters for a 1280 px inner rail. Step down to 64/32/16 px at 1024/768/390. Full-bleed art is outside the rail.                                                                                                            |
| Rounded cards, subtle elevation, responsive controls                             | Start at `radiusCard`/`radiusControl` (12 px), `radiusPill`, `shadowXs`/`shadowSm`, `durationFast`/`durationBase`, `easeStandard`. Use contrasting `focusRing` and `focusRingOffset` colors with `ringWidth`/`ringOffset` of 2 px instead of a glow. Respect reduced motion.                                                                |
| Compositions                                                                     | Reuse `Header`, `Footer`, `HeroSection`, `ProductCardSlot`, `FeaturedCategories`, `TrustStrip`, `FaqPreview`, `NewsletterSection`, `PdpMediaGallery`, `PdpBuyBox` and `ContactContent`. Change only presentation in the pack; see the plan for the server data and admin work.                                                              |

**Pre-Lite contrast checks, not approvals.** Using the [repository calculator](../../src/themes/color-contrast.ts)
with opaque sRGB pairs, the suggested `#1D63FF` against white is 4.91:1 and the existing link blue
`#2563EB` is 5.17:1. Start with the latter for the light accent. `#60A5FA` against `#0B1020` is
7.45:1 for dark. One S1-like sample `#2370FE` on white is only 4.36:1. Current light `fgMuted` on
`surfaceSelected`/`surfaceMuted` is 4.37/4.34:1. `fgInverse` left unchanged on `surfaceHover` is
1.05:1 in light; dark `focusRing` directly on `surfaceInverse` is 2.43:1. Change foreground and
background together, verify offset contrast and remeasure rendered states including over art.
The 33 standard contrast pairs per mode do not cover every such combination.

### 11.3 Lite implementation and comparison

**Implemented on this branch.** The `bune-retail` v1.1.0 preset is pinned across localized routes,
not just on the landing page. Mode and density remain independent. The existing hero slot uses the
same catalog projection as the fallback, with token-colored SVG folds and a cobalt lead action.
`BrandLogo` keeps the configured name with a decorative initial, not an approved logo asset.
Confirm the mark with the owner before launch. No reference photo, embedded payment logo,
review score, delivery time or sample navigation was imported. The benefit row links
to the actual shipping, account, contact and return routes. The two example banners are omitted.

- **Contrast.** Opaque pairs, `contrastRatio` from `src/themes/color-contrast.ts`: light accent
  `#1D5CF2`/white 5.43:1; link `#174FDA`/selected 6.09:1; muted `#475569`/sunken 7.06:1;
  stock `#007956`/success background 5.15:1. Dark accent `#60A5FA`/ink 7.45:1; link
  `#87BBFF`/selected 7.86:1. These samples are not a comprehensive accessibility audit.
- **Geometry.** 52 px header token, 10 px control radius, 12 px cards, 16 px overlays. In the
  Spanish comparison, a 48 px two-line heading, 44 px hero actions, 40 px card actions and
  16 px gaps at 1024 px. The media wells reserve height before image decoding. Home cards use
  7:4 product wells; the PDP uses a 4:3 frame, not the old ineffective `aspect-4/3` utility.
- **Type.** Self-hosted Montserrat Latin normal, weights 400/500/600/700/900, from
  `@fontsource/montserrat@5.3.1` (SIL OFL 1.1, license alongside files). Each cmap includes Latin
  and Spanish accents. After `document.fonts.ready`, Chromium's `CSS.getPlatformFontsForNode`
  reported a custom Montserrat face for the h1, navigation, card title and lead action text.
  A fallback rendered the arrow glyph. These are actual glyph observations, not just a CSS stack.
- **Returning visitors.** Warm the five `77ba4d5` fonts on one origin with the one-year immutable
  policy in `vercel.json`. Without clearing the cache or intercepting requests, serve the repaired
  files at the same URLs, then load Lite on that origin. In Chromium 158, changing the bytes alone
  caused no new requests and left 76 of 78 sample glyphs on fallback at each weight. The relative
  CSS sources produced five new `/_next/static/media/` requests. All 52 ASCII letters, 10 digits
  and 16 Spanish characters rendered in Montserrat at each weight in `en` and `es-MX`.
  [The browser regression](../../tests/e2e/storefront-lite-fonts.spec.ts) checks the built URLs
  and rendered sample; the warm-cache comparison was a separate local probe.
- **Media and content.** A stable public image route supplies the first owned product upload.
  The comparison used four temporary generated product photos and test records in an isolated
  catalog, **not** store inventory. Missing or failed uploads show the neutral package mark.
  Long names wrap; unusually long titles grow the row. The hero description is a three-line
  excerpt at most. The PDP remains the source for full text, variants and ordering.
- **Interaction recheck after #36.** [Chromium checks](../../tests/e2e/storefront-lite-visual.spec.ts)
  sample computed opaque text against the painted padding, plus focus ring against both the
  offset and surrounding surface. Holding the pointer down and moving off the control exposed
  contrast as low as 1.09:1 on the story link and 1.72:1 on footer preferences. The story now
  pairs each state locally; the footer retains the inverse foreground. No Button default changed
  in this batch. Escape and Close restore the opener. Saving from the disappearing banner focuses
  footer preferences; Shift+Tab and Tab still reach the accessibility link and return.
- **Phone recheck.** Below 640 px, stack FAQ, signup and footer groups. At 320 and 390 px the
  input and button each measured 248 and 318 px wide respectively. At 768, 1024 and 1440 px the
  controls shared a row and the footer used four columns. Light/comfortable and dark/compact
  Spanish checks used a 240-character unbroken name, long description, 16×12 test upload and a
  missing image object. No root overflow. At 320 px the saving had overlapped the photo box by
  44 px. It now sits in its own row 8 px below it, within the existing hero media height.
  These are layout fixtures, not approved store imagery.
- **Limits.** [Local measurements and rollout](./BUNE-RETAIL-STOREFRONT-PLAN.md#2-landing-comparison)
  record the actual differences. Recheck with merchant media and real copy. The reference's short
  height does not take priority over readable names, true savings, consent, or statutory identity.
  S2/S3 were checked for shared styling only, not implemented as full redesigns.

Rendered contrast ratios after correction (Chromium 158, English). Pressed includes both with and
without hover. Text threshold 4.5:1; ring threshold 3:1. These are samples of two controls only.

| Control | Mode | Normal | Hover | Pressed | Focus text | Ring |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Story | Light | 18.93 | 18.93 | 17.40 | 18.93 | 18.93 |
| Story | Dark | 18.10 | 18.10 | 14.91 | 18.10 | 18.10 |
| Footer preferences | Light | 18.93 | 18.93 | 18.93 | 18.93 | 18.93 |
| Footer preferences | Dark | 18.10 | 18.10 | 18.10 | 18.10 | 18.10 |
