# Commerce Starter — Theming Specification (`THEMING_SPEC.md`)

**Version:** 1.0.0  
**Status:** Authoritative Standard  
**Module Path:** `src/themes/*`

---

## 1. Architectural Overview

Commerce Starter separates **visual styling and layout geometry** from **business operations** (cart, checkout, slot locking, Jitsi rooms, RBAC) using a 3-layer theming architecture:

~~~
┌────────────────────────────────────────────────────────────────┐
│ Layer 3: Slot-Level Component Overrides (src/themes/slot-*)    │
│          Swap entire UI sections (Hero, Cards, Header, Footer) │
├────────────────────────────────────────────────────────────────┤
│ Layer 2: Theme Presets & Layout Config (src/themes/presets.ts) │
│          Curated palettes, typography pairings, shape & layout │
├────────────────────────────────────────────────────────────────┤
│ Layer 1: Semantic CSS Custom Properties (:root & .dark tokens) │
│          Zero-rebuild runtime CSS variables for surfaces & fg  │
└────────────────────────────────────────────────────────────────┘
~~~

Downstream projects can customize the storefront at two levels:
1. **Pure Token & Config Theming (Zero component changes):** Switch between built-in presets (`minimal-mono`, `warm-editorial`, `cyber-modern`) or define custom color/font/radius tokens in `src/themes/presets.ts`.
2. **Slot-Level Component Overrides:** Register custom React components for specific storefront slots (`HeroSection`, `ProductCard`, `Header`, etc.) via `registerSlotOverride()`.

---

## 2. Semantic Design Token Contract

Every `ThemePreset` defines token values for both `light` and `dark` modes, plus shared `typography`, `shape`, and `layout` settings.

### 2.1 Surface Tokens (`--surface-*`)

| CSS Variable | TypeScript Property | Purpose |
| :--- | :--- | :--- |
| `--surface-page` | `surfacePage` | Primary background of the document body and pages |
| `--surface-card` | `surfaceCard` | Background of product cards, account panels, and table containers |
| `--surface-elevated` | `surfaceElevated` | Slide-over drawers, popovers, modals, and hover states |
| `--surface-muted` | `surfaceMuted` | Secondary sections, filter bars, and subtle callout blocks |

### 2.2 Foreground Tokens (`--fg-*`)

| CSS Variable | TypeScript Property | Purpose |
| :--- | :--- | :--- |
| `--fg-default` | `fgDefault` | Primary headings and body text (WCAG AA/AAA contrast against `--surface-page`) |
| `--fg-muted` | `fgMuted` | Secondary descriptions, subtitles, and metadata |
| `--fg-subtle` | `fgSubtle` | Placeholders, breadcrumbs, and disabled labels |
| `--fg-inverse` | `fgInverse` | Text rendered on inverse/contrasting surfaces |

### 2.3 Brand & Accent Tokens (`--brand-*`)

| CSS Variable | TypeScript Property | Purpose |
| :--- | :--- | :--- |
| `--brand-primary` | `brandPrimary` | Primary CTA buttons, selected variant/slot pills, active indicators |
| `--brand-primary-hover` | `brandPrimaryHover` | Hover/active state for primary interactive elements |
| `--brand-primary-fg` | `brandPrimaryFg` | Foreground label color inside `--brand-primary` elements |
| `--brand-accent` | `brandAccent` | Secondary highlights, promotional badges, and focus rings |

### 2.4 Border & Divider Tokens (`--border-*`)

| CSS Variable | TypeScript Property | Purpose |
| :--- | :--- | :--- |
| `--border-subtle` | `borderSubtle` | Hairline row dividers and subtle section separators |
| `--border-default` | `borderDefault` | Standard card, input, and button borders |
| `--border-strong` | `borderStrong` | Emphasized or hovered input/card borders |

### 2.5 Status & Feedback Tokens (`--status-*`)

| CSS Variable | TypeScript Property | Purpose |
| :--- | :--- | :--- |
| `--status-success` | `statusSuccess` | Live availability indicators, paid badges, confirmation banners |
| `--status-warning` | `statusWarning` | Low-stock warnings, grace-period notices, pending states |
| `--status-error` | `statusError` | Validation errors, out-of-stock states, cancellation actions |
| `--status-info` | `statusInfo` | Informational callouts and neutral system badges |

### 2.6 Typography & Shape Tokens (`--font-*`, `--radius-*`)

| CSS Variable | TypeScript Property | Purpose |
| :--- | :--- | :--- |
| `--font-sans` | `fontSans` | Default UI and body font stack |
| `--font-display` | `fontDisplay` | Hero titles and major section headings |
| `--font-mono` | `fontMono` | SKUs, order numbers, booking references, prices |
| `--heading-tracking` | `headingTracking` | Letter-spacing for display headings |
| `--heading-weight` | `headingWeight` | Font-weight for display headings |
| `--radius-sm` | `radiusSm` | Badges, small pills, checkboxes |
| `--radius-md` | `radiusMd` | Inputs, standard buttons, slot pills |
| `--radius-lg` | `radiusLg` | Cards, dropdowns, accordions |
| `--radius-xl` | `radiusXl` | Hero containers, modals, media galleries |
| `--radius-full` | `radiusFull` | Circular avatars and pill tags |

---

## 3. Built-in Theme Presets

Commerce Starter ships with three production-ready presets in `src/themes/presets.ts`:

### 3.1 `minimal-mono` (Minimal Monochrome — Default)
- **Aesthetic:** Architectural monochrome inspired by modern design studios.
- **Palette:** Pure white (`#ffffff`) and carbon (`#0a0a0a`) with `#171717` primary CTAs.
- **Typography:** Geometric sans-serif (`Inter` / system-ui) with tight `-0.025em` tracking.
- **Geometry:** Balanced rounded corners (`0.5rem` controls, `0.75rem` cards).

### 3.2 `warm-editorial` (Warm Editorial Atelier)
- **Aesthetic:** Tactile luxury and editorial storytelling for lifestyle, consulting, or boutique brands.
- **Palette:** Warm alabaster (`#faf7f2`) and sand (`#f5efe6`), espresso text (`#292524`), and terracotta primary accents (`#9a3412`).
- **Typography:** Editorial serif display headings (`Playfair Display` / `Georgia`) paired with clean sans body copy.
- **Geometry:** Softer, generous border radii (`0.75rem` controls, `1rem`–`1.5rem` cards).

### 3.3 `cyber-modern` (Cyber Technical)
- **Aesthetic:** High-contrast technical precision for developer tools, AI deliverables, and engineering consultancies.
- **Palette:** Crisp slate (`#f8fafc`) and deep midnight carbon (`#090d16`) with emerald (`#059669` / `#10b981`) and sky (`#0284c7`) accents.
- **Typography:** Monospace display headings (`JetBrains Mono`) with technical sans body text.
- **Geometry:** Sharp, engineered corners (`0.125rem`–`0.375rem`).

---

## 4. Creating & Registering a Custom Theme

To add a new theme preset:

1. Open `src/themes/types.ts` and add your theme key to `ThemeId`:
~~~ts
export type ThemeId = "minimal-mono" | "warm-editorial" | "cyber-modern" | "nordic-forest";
~~~

2. Define your preset object in `src/themes/presets.ts` implementing `ThemePreset` and add it to `THEME_PRESETS`:
~~~ts
export const nordicForestTheme: ThemePreset = {
  id: "nordic-forest",
  name: "Nordic Forest",
  description: "Deep pine greens and birch neutrals.",
  light: {
    surfacePage: "#f6f7f5",
    surfaceCard: "#ffffff",
    // ...all required ThemeColorTokens
  },
  dark: {
    surfacePage: "#0c1410",
    surfaceCard: "#132019",
    // ...all required ThemeColorTokens
  },
  typography: { ... },
  shape: { ... },
  layout: { ... },
};
~~~

3. Set `activeTheme: "nordic-forest"` in `src/config/store.config.ts` or pass `defaultThemeId="nordic-forest"` to `<ThemeProvider>`.

---

## 5. Using Semantic Tokens in Components

Components consume tokens through the Tailwind utilities generated from
`tailwind.config.ts`. Do not use inline `style={{}}` for themeable values, and do not
use palette classes (`bg-zinc-900`), hex values, or `dark:` variants.

~~~tsx
<section className="rounded-card border border-border-subtle bg-surface-card p-card text-fg-default">
  <h2 className="font-display tracking-tight text-fg-default">Themed Heading</h2>
  <button className="rounded-control bg-brand-primary px-control py-2 text-brand-primary-fg hover:bg-brand-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
    Primary Action
  </button>
</section>
~~~

For the full token inventory, Tailwind mapping, component conventions, and surface/region contracts,
and the governance gates, see `docs/specs/DESIGN-SYSTEM_SPEC.md`. Where the two documents
disagree, the design-system spec wins.

## Runtime activation (ISS-104)

Bundled packs are activated server-side by `src/themes/activate.ts`, imported from
`src/app/[locale]/layout.tsx`. Selection:

- `store.config.ts` -> `activeThemeConfig.themePacks` (default `[]`)
- Env override `THEME_PACKS=atelier-sample[,editorial-reference]` (used by tests and CI)

Activation registers the pack preset (CSS variables via `ThemeProvider`), slot overrides, and screen packs.
Everything is cleared before registering, and registration happens once per server process. Pack slot keys must be
valid `StorefrontSlotName` values (`HeroSection`, `ProductCard`, ...); the pack validator rejects anything else.

Current wiring: `HeroSection`, `FeaturedGrid`, `FeaturedCategories`, `TrustStrip`, `BrandStory`, `FaqPreview`, and
`NewsletterSection` on the landing page; `ProductCard` in the catalog grid; plus `Header` and `Footer` in the locale
layout. All ten `<CommerceScreen>` routes are wired (landing, catalog, product detail, checkout, order confirmation,
about, contact, FAQ, terms, privacy). Only `LandingScreen` and `CatalogScreen` have bundled pack implementations;
the other eight use page-local fallbacks until `ISS-204` extracts them into contracted surface defaults.
`SlotPropsMap` is keyed by `StorefrontSlotName`.
`FooterSlotProps.policyLinks` entries carry an optional `labelKey` that resolves through the `Navigation` catalog
(`footerLinks.*`); `label` remains the untranslated fallback for consumers that do not resolve i18n.

All ISS-104 slot targets render through `<StoreSlot>` (`Header`, `Footer`, `HeroSection`, `FeaturedGrid`,
`FeaturedCategories`, `TrustStrip`, `BrandStory`, `FaqPreview`, `NewsletterSection`, `ProductCard`,
`PdpMediaGallery`, `BookingSlotPicker`), and all 10 `<CommerceScreen>` routes are wired. Two slot-contract
gaps are tracked in `DESIGN-SYSTEM-AUDIT.md` (DS-M03): `PromoBar` renders inside `Header` rather than through
its own slot, and `CartDrawerSlotProps` has no matching `StorefrontSlotName`. `ISS-204` resolves both (register
as real slots, preferred). Three integrations are worth calling out:

- `ProductCard` is client-bound; its fallback lives in `src/components/catalog/product-card-slot.tsx` and receives only
  serializable product fields.
- `PdpMediaGallery` is resolved on the server and passed into the client PDP component as a React node. The fallback
  keeps the current letter placeholder; the stock badge stays client-side.
- `BookingSlotPicker` renders on `productType === "booking"` and wraps the existing client picker
  (`src/components/pdp/booking-slot-picker.tsx`) with the `{ variantId, durationMinutes }` slot contract.


## Legal content boundary (ISS-125)

`FooterSlotProps.legalIdentity` is an optional, serializable public identity DTO
resolved on the server; new footers should render it rather than treating
`storeConfig.brand` as legal authority. Refunds and accessibility are included
in `policyLinks`. Never import `config/legal.ts` or the DB repository into a
client theme component.

Privacy/Terms screen overrides receive safe legal content in `children`, not an
HTML string. Preserve the document/version/date; style the content without
replacing it with hard-coded policies. Draft/demo/fallback warnings are rendered
outside the replaceable screen. The simplified privacy notice is data for future
consent surfaces, not a theme-owned policy. See `docs/domains/compliance.md`.


## Legal and checkout invariants (ISS-126)

MX statutory identity is rendered by the server layout **outside** the replaceable
Footer slot. Do not duplicate or hide it. The existing footer prop remains public
server-resolved `LegalIdentity`; never import DB/server-only config into a client
slot. Unknown settings/DB failures retain an explicit unavailable-identity
region with pending fields, including cold starts; a theme cannot hide it or
invent configured identity. Review/integrity warnings remain outside Privacy/Terms
screen replacement. A mismatched published row uses safe immutable history/draft,
not unchecked copy; archive restoration does not silently republish.

A custom CheckoutScreen must use the reusable `LegalConsent` (or equivalent
unchecked required terms/privacy controls with localized links outside their
labels, linked by `aria-describedby` so reading never toggles acceptance), submit web
checkboxes `acceptTerms=on` / `acceptPrivacy=on`, and call `checkoutAction` rather
than order persistence directly. Headless screens submit literal booleans to the
API. Server validation and uncached version resolution cannot be replaced by a
checkbox, hidden version field, localStorage value or a theme's state. Missing
acceptance is rejected even if a screen omits these controls. Demo acceptance is
explicitly not reviewed live consent. Mandatory acceptance/order validation also
runs on replay, but current readiness/version resolution is only for a new order;
settled/pending replays keep original consent even after legal becomes unready.
Update keyboard and visual tests when replacing checkout.
