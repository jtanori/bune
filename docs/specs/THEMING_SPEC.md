# Commerce Starter — Theming Specification (`THEMING_SPEC.md`)

**Version:** 1.0.0  
**Status:** Authoritative Standard  
**Module Path:** `src/themes/*`

---

The admin users-page session revocation form (ISS-213) uses the existing Button
and native confirmation; it introduces no theme token, slot, or screen override.
Its authorization and session behavior remain server-owned.

## 1. Architectural Overview

Visual token values and replaceable UI regions are separate parts of the theming system. Token presets
change presentation through generated CSS; slot and screen packs replace implementations while keeping
routes, data ownership, and business behavior intact.

```
Layer 3: Commerce screen packs       Full-screen surface overrides
Layer 2: Storefront slot packs       Typed region overrides
Layer 1: Theme presets               Complete tokens -> generated themes.css
Runtime: server-rendered cookies     data-theme / data-mode / data-density
```

`ThemeProvider` is a small client context for the theme switcher. It does not generate CSS or inject a
`<style>` element. The root layout imports the checked-in `src/themes/generated/themes.css`; the locale
layout resolves the allowlisted theme, mode, and density cookies before rendering the first HTML.
There is no `.dark` class contract, inline theme style, or theme bootstrap script.

A preset is visual configuration only. It may not hide/reorder page regions or change routes, policy,
consent, checkout, inventory, booking, authorization, or legal behavior. Use the typed slot and screen
registries for region/surface replacements.

## 2. Semantic Design Token Contract

`docs/specs/DESIGN-SYSTEM_SPEC.md` §3.3 is the single, exhaustive token inventory. Do not define a
second vocabulary in this document. A current `ThemePreset` has this shape:

```ts
interface ThemePreset {
  id: ThemeId;
  name: string;
  description: string;
  tokens: {
    semantic: { colors: { light: ThemeColorTokens; dark: ThemeColorTokens } };
    primitive?: ThemePrimitiveTokens;
    component?: ThemeComponentTokens; // aliases to required semantic colors only
  };
  typography: ThemeTypographyTokens; // family, size/leading, weight, tracking, prose width
  spacing: ThemeSpacingTokens; // primitive and semantic scales
  shape: ThemeShapeTokens; // radii, widths, ring
  elevation: ThemeElevationTokens;
  motion: ThemeMotionTokens;
  layoutTokens: ThemeLayoutTokens; // containers, gutter, header height, z-index
  density: {
    comfortable: ThemeComponentGeometryTokens;
    compact: ThemeComponentGeometryTokens;
  };
}
```

Every semantic color is emitted as a raw CSS custom property plus a space-separated `-rgb` companion,
so utilities such as `bg-surface-card/80` compile with alpha. Typography, spacing, shape, elevation,
motion, layout, and geometry values are shared across color modes; the semantic colors are emitted for
both light and dark, while `system` resolves through `prefers-color-scheme`. `data-density="compact"`
selects the compact geometry values; `comfortable` is the default.

The legacy root `ThemePreset.layout` field and its page-composition values were removed by ISS-200.
The §3.3 container/gutter/header-height/z-index family lives in the separate `ThemePreset.layoutTokens`
object. Presets cannot control page composition; use a `CommerceScreensPack` or typed slot override.

The generator validates every preset and writes the deterministic, static artifact
`src/themes/generated/themes.css`:

```bash
npm run theme:css     # regenerate after changing a preset
npm run theme:check   # deterministic freshness and generated-size budget check
```

`BUNDLED_THEME_PRESETS` and the closed cookie allowlist must contain the same IDs. Unknown cookie values
fall back to the configured bundled default and are reported by the server; request data is never
interpolated into CSS.

---

## 3. Built-in Theme Presets

Commerce Starter ships with three core presets in `src/themes/presets.ts` and a fourth generated token preset (`atelier-sample`) bundled with the sample pack. All four IDs are present in the generator/cookie allowlists.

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

## 4. Adding a Bundled Theme Preset

A theme becomes selectable only when its preset CSS is generated and its ID is in the closed build-time
allowlist. Adding a preset therefore requires all of the following in one change:

1. Define a complete `ThemePreset` in `src/themes/presets.ts` or a bundled pack. Include every required
   color in both modes and every shared §3.3 token family. Do not copy the old flat `light` / `dark`
   shape or the removed layout flags.
2. Register its ID and display name in `BUNDLED_THEME_OPTIONS` (`src/themes/types.ts`) and add its
   preset to `BUNDLED_THEME_PRESETS` (`src/themes/preset-catalog.ts`). The generator fails when these
   lists drift.
3. Run `npm run theme:css`, then `npm run theme:check`; both preset validation and the gzip budget
   must pass.
4. Add/activate a static pack only through the server pack registry. `theme:import` validates a pack;
   it does not dynamically emit CSS or widen the cookie allowlist.

Do not set `activeThemeConfig.activeTheme` to an ID that has not been generated and allowlisted.

## 5. Using Semantic Tokens in Components

Components consume tokens through the Tailwind utilities generated from `tailwind.config.ts`. The
mapping is Tailwind 3 compatible and uses CSS custom properties; color utilities resolve through RGB
channels to retain opacity support. Do not use palette classes, raw hex values, `dark:` variants, or
inline `style={{}}` for themeable values.

```tsx
import { Button } from "@/components/ui/button";

<section className="mx-auto max-w-page rounded-card border border-border-subtle bg-surface-card p-card text-fg-default">
  <h2 className="font-display text-2xl font-semibold tracking-tight text-fg-default">
    A themed heading
  </h2>
  <Button>Primary Action</Button>
</section>;
```

Use type, space, elevation, motion, layout, and component-geometry utilities from §3.4 as appropriate
(for example `text-3xs`, `p-card-padding`, `shadow-xs`, `max-w-dialog-md`, and `h-control-sm`). Density
is selected by the server-rendered `data-density` attribute, not by markup branches.

Interactive elements and form controls come from the atom library in `src/components/ui/`
(`ISS-201`) rather than hand-written class strings: a raw `<button>` or `<input>` repeats the design
decision and drifts from the focus/disabled/loading contract. The utilities above are what those atoms
consume, and are what a new atom should use.

For the full inventory, mapping, accessibility rules, component conventions, and surface contracts, see
`docs/specs/DESIGN-SYSTEM_SPEC.md`. The generated `docs/specs/COMPONENT-CATALOG.md` records each
component's token consumption from the manifest (for example, `ProductDetailClient` uses `space-12`);
regenerate it when a component's token use changes. Where documents disagree, the design-system spec wins.

### 5.1 Empty, zero, and offline regions (ISS-217)

The empty/zero/offline regions introduced by ISS-217 — `EmptyState` (with its optional
`secondaryAction`), `CartEmptyState`, `OfflineNotice`, `ImageDropzone`, and the admin inbox region —
add **no new tokens**. They are composed from the existing semantic set, which is what keeps a theme
switch a CSS-variable swap rather than a component rewrite:

| Region           | Surface                                            | Text                                                        | Border / surface                   | Emphasis                                                                              |
| ---------------- | -------------------------------------------------- | ----------------------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------- |
| `EmptyState`     | `bg-surface-muted`                                 | `text-fg-muted` body, `text-fg-default` heading             | `border-border-default` dashed     | `Button` primary + `variant="outline"` secondary                                      |
| `CartEmptyState` | inherits (`border-0 bg-transparent` in the drawer) | `text-fg-muted`                                             | drawer overrides the boxed default | same two actions, never a checkout CTA                                                |
| `OfflineNotice`  | `Alert tone="warning"`                             | inherits the alert's tone tokens                            | alert-owned                        | retry is `variant="outline" size="sm"`                                                |
| `ImageDropzone`  | `bg-surface-muted`, dashed `border-border-default` | `text-fg-muted` hint; rejections are `Alert tone="warning"` | `rounded-control border-control`   | drag-active is `data-[drag-active=true]:border-brand-primary` + `bg-surface-selected` |

Rules that follow from the token contract:

- A new state gets no new color. "Offline" and "rejected" are `warning` tones and "all clear" is a
  `success` tone; a state that needs a fifth meaning needs a token discussion, not a hex. The table
  above covers these regions only and is not the utility inventory — `text-status-success-fg`, for
  one, is defined and used by `ProductImagesPanel` without appearing here. Two names that look
  plausible but are **not** in `tailwind.config.ts` are `bg-surface-subtle` and
  `text-status-danger-fg`; check the config before using a utility you did not see in a component.
- Density is still server-selected. These regions use `p-card`, `gap-inline`, and `text-2xs` rather
  than fixed pixel padding so `data-density` keeps working.
- Nothing in these regions is theme-specific. `dark:` variants and `style={{}}` remain forbidden, so
  all three bundled presets render them correctly without per-theme overrides.
- Announcements are structural, not visual: `OfflineNotice` keeps one `role="status"` node mounted
  for the life of the shell (ARIA22) and toggles only its text, so a theme cannot accidentally remove
  the live region by restyling it.

## Runtime activation (ISS-104)

`src/app/layout.tsx` imports `globals.css` and the generated theme CSS once. The locale layout resolves
`commerce_theme`, `commerce_theme_mode`, and `commerce_theme_density` from cookies against closed
allowlists and renders `data-theme`, `data-mode`, and `data-density` on `<html>`. Invalid values fall
back safely and produce a server warning. The client `ThemeProvider` updates the same attributes and
persists only validated values. No token values are fetched or injected at runtime.

`activateThemePacks()` registers only statically bundled packs from `activeThemeConfig.themePacks` or
`THEME_PACKS`; the selected token preset must already have generated CSS and an allowlisted ID. Screen
packs do not implicitly add a token preset.

Current wiring: `HeroSection`, `FeaturedGrid`, `FeaturedCategories`, `TrustStrip`, `BrandStory`, `FaqPreview`, and
`NewsletterSection` on the landing page; `ProductCard` in the catalog grid; plus `PromoBar`, `Header`, `Footer`, and
`CartDrawer` in the locale layout. All ten `<CommerceScreen>` routes are wired (landing, catalog, product detail,
checkout, order confirmation, about, contact, FAQ, terms, privacy). `LandingScreen` and `CatalogScreen` have bundled
pack overrides; all ten screens have built-in defaults in `src/components/surfaces/commerce-screen-defaults.tsx`,
composed from the storefront, checkout, or legal templates. The route remains the owner of its content and state.
`SlotPropsMap` is keyed by `StorefrontSlotName`.
`FooterSlotProps.policyLinks` entries carry an optional `labelKey` that resolves through the `Navigation` catalog
(`footerLinks.*`); `label` remains the untranslated fallback for consumers that do not resolve i18n.

The locale layout resolves `PromoBar` and `CartDrawer` through `<StoreSlot>` using their typed empty-props
contracts. They are shared-shell slots, not regions inside `StorefrontTemplate`: the localized root layout also wraps
account/admin routes and retains Header/Footer, statutory identity, consent, and overlays. Every declared slot must
have a `<StoreSlot>` usage or an explicit reserved annotation; `tests/unit/storefront-slot-usage.test.ts` enforces
that inventory. ISS-204 resolves the prior DS-M02/DS-M03 findings; the original audit evidence remains historical.
Three integrations are worth calling out:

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

## Admin pagination/state boundaries (ISS-203)

Theme and screen packs remain presentation-only: do not move authorization,
filter parsing, paging queries, or detail existence checks into a pack. Keep the
route-owned table footer and loading/error/empty contracts intact. Loading is a
list-local boundary, not an ancestor fallback that streams before a detail 404.
These changes add no theme token, screen slot, or frozen surface prop.

Users-list packs must preserve the pre-stream route capability check and may not
wrap that decision in a loading boundary; denied requests retain HTTP redirects.

The same pre-stream capability rule applies to products, orders, customers,
inventory, jobs, newsletter, deliverables, sessions, contact and LLM costs. Their
route guard resolves before the page-local loading boundary; segment loading
must not wrap denial. Preserve existing redirect destinations (inventory: login;
other capability denials: admin), data queries, scoped pagination and frozen props.
