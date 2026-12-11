# Commerce Starter — Theming Specification (`THEMING_SPEC.md`)

**Version:** 1.0.0
**Status:** Authoritative Standard
**Module Path:** `src/themes/*`
**Companion:** `docs/specs/DESIGN-SYSTEM_SPEC.md` is normative for tokens (§3), components (§4), and
surfaces (§5). This document owns the layer model, the runtime, the preset/pack workflow, and the
shipped status of screens and slots. Where the two disagree, `DESIGN-SYSTEM_SPEC.md` wins.

---

Admin feature components (for example `CatalogImportWizard`, ISS-213) use the
same semantic surface/text/border/status tokens; their native file input is a
dated audit allowlist exception, not a theme override.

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

### 1.1 What is shipped (measured 2026-12-10, Bune fork working tree)

| Piece                             | State                                                                                                                                                       |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token presets                     | 3 core presets (`minimal-mono`, `warm-editorial`, `cyber-modern`) + 2 bundled pack presets (`atelier-sample`, `bune-retail`)                                |
| Semantic colors                   | 64 required tokens per mode, light **and** dark; every one emits a raw variable and an `-rgb` companion                                                     |
| Generated CSS                     | `src/themes/generated/themes.css`, deterministic, 92,088 bytes / 10,522 bytes gzip; `theme:check` green                                                     |
| Contrast                          | 33 required pairs per preset per mode, enforced by `tests/unit/design-tokens.test.ts`                                                                       |
| Storefront slots                  | 14 declared `StorefrontSlotName`s, all rendered through `<StoreSlot>`                                                                                       |
| Screen contracts                  | 10 keys, all wired through `<CommerceScreen>`; all 10 have a built-in default template and integration contract coverage                                    |
| Bundled **screen pack** overrides | **2 of 10** (`LandingScreen`, `CatalogScreen` in `editorial-reference`); additional pack coverage is optional and separate from default-screen completeness |
| Surface states                    | `ready`/`loading`/`empty`/`error`/`unauthorized` supported by the shared boundary; catalog loading and empty routes are wired                               |
| Admin/account/auth surfaces       | `AdminShell` + `AdminTemplate` (22 admin TSX files), `AccountSurface`, `AuthTemplate`, `ErrorTemplate`                                                      |
| Palette-class debt                | 350 palette utilities in 27 files (comment-stripped census)                                                                                                 |

Two things are deliberately not claimed: the UI is not "fully themed" (ISS-205 owns adoption and
density migration), and two bundled screen-pack overrides are not ten bundled pack implementations.
The ten built-in default surfaces are complete; pack authors may add more overrides incrementally.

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
    primitive?: ThemePrimitiveTokens; // --ref-* hex values, preset-only
    component?: ThemeComponentTokens; // aliases to required semantic COLOURS only
  };
  typography: ThemeTypographyTokens; // families, 12-step size/leading scale, weights, tracking, prose width
  spacing: ThemeSpacingTokens; // primitive steps + semantic rhythm
  shape: ThemeShapeTokens; // radii, border widths, ring width/offset
  elevation: ThemeElevationTokens; // shadow-xs..xl + overlay
  motion: ThemeMotionTokens; // durations + easings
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

**Component tokens are colour aliases, not geometry.** `ThemeComponentTokens` is
`Partial<Record<string, \`var(--${SemanticThemeColorName})\`>>`, and the validator enforces it: the key
must be kebab-case with at least one hyphen (`^[a-z][a-z0-9]*(?:-[a-z0-9]+)+$`) and the value must be
`var(--<required-color>)`, e.g. `"card-border": "var(--border-subtle)"`. A hex value, a non-colour
token, or a geometry value is rejected. Control heights, card padding, table row height, dialog widths,
icon and avatar sizes, and skeleton radius live in `density.comfortable`/`density.compact`
(`ThemeComponentGeometryTokens`), *not* in `tokens.component`.

The legacy root `ThemePreset.layout` field and its page-composition values were removed by ISS-200;
`validateThemePreset` rejects a preset that reintroduces it. The §3.3
container/gutter/header-height/z-index family lives in the separate `ThemePreset.layoutTokens` object.
Presets cannot control page composition; use a `CommerceScreensPack` or typed slot override.

The generator validates every preset and writes the deterministic, static artifact
`src/themes/generated/themes.css`:

```bash
npm run theme:css     # regenerate after changing a preset
npm run theme:check   # deterministic freshness and generated-size budget check
```

`BUNDLED_THEME_PRESETS` (`src/themes/preset-catalog.ts`) and the closed cookie allowlist
(`BUNDLED_THEME_OPTIONS` in `src/themes/types.ts`) must contain the same IDs; the generator fails when
they drift. Unknown cookie values fall back to the configured bundled default and are reported by the
server; request data is never interpolated into CSS.

---

## 3. Built-in Theme Presets

Commerce Starter ships with three core presets in `src/themes/presets.ts` and two pack presets
(`atelier-sample`, `bune-retail`) bundled with their packs. All five IDs are present in the generator
and cookie allowlists. The values below are the shipped token values; they are what a preset switch
actually changes.

### 3.1 `minimal-mono` (Minimal Monochrome — Default)

- **Aesthetic:** Architectural monochrome inspired by modern design studios.
- **Palette (light):** page `#ffffff`, card `#ffffff`, elevated `#fafafa`, inverse `#171717`, primary
  action `#171717` with `#ffffff` foreground, link `#1d4ed8`.
- **Palette (dark):** page `#0a0a0a`, brand primary inverts to `#f5f5f5` with `#0a0a0a` foreground.
- **Typography:** system sans (`Inter` first in the stack) for display and body with `-0.025em`
  heading tracking; weights 400/500/600/700.
- **Geometry:** `0.5rem`-class control radius, `0.75rem`-class card radius.

### 3.2 `warm-editorial` (Warm Editorial Atelier)

- **Aesthetic:** Tactile luxury and editorial storytelling for lifestyle, consulting, or boutique brands.
- **Palette (light):** page `#faf7f2` (alabaster), elevated `#f5efe6` (sand), text `#292524`
  (espresso), primary `#9a3412` (terracotta) with `#ffffff` foreground, accent `#b45309`.
- **Typography:** serif display stack (`Georgia`, then `Playfair Display`) with a `Plus Jakarta Sans`
  body stack.
- **Geometry:** softer, more generous radii than `minimal-mono`.

### 3.3 `cyber-modern` (Cyber Technical)

- **Aesthetic:** High-contrast technical precision for developer tools, AI deliverables, and engineering
  consultancies.
- **Palette (light):** page `#f8fafc`, card `#ffffff`, inverse `#0f172a`, primary `#047857` (emerald
  700), focus ring `#0284c7` (sky). **Dark:** page `#090d16`, card `#0f172a`, inverse `#f8fafc`,
  primary `#10b981` (emerald 500 — the dark set is intentionally brighter, not a tint of the light one).
- **Typography:** monospace display stack (`JetBrains Mono` after the system mono stack) with an
  `Inter` body stack.
- **Geometry:** sharp, engineered corners (`0.125rem`–`0.375rem`).

### 3.4 `atelier-sample` (bundled pack preset)

- Ships inside `src/themes/packs/atelier-sample/index.ts` as `preset`, alongside two slot overrides
  (`HeroSection`, `ProductCard`). It exists to prove the pack path end to end and is activated with
  `THEME_PACKS=atelier-sample`.

### 3.5 `bune-retail` (bundled pack preset)

- Ships inside `src/themes/packs/bune-retail/index.tsx` as `preset`, with one slot override
  (`HeroSection`, the ink hero band). Activated with `THEME_PACKS=bune-retail` or by naming it in
  `activeThemeConfig.themePacks`; naming it also makes it the default preset.
- **Aesthetic:** Bune.mx consumer-electronics retail — ink actions on white, Montserrat, dense
  11–14 px utility type, hairline cards, 12 px control radius, pill micro-badges.
- **Palette (light):** page `#ffffff`, card `#ffffff`, inverse/brand primary `#0b1020` with `#ffffff`
  foreground, link `#2563eb`, accent `#f59e0b` (ratings), hairline `#e2e8f0` (`borderSubtle`).
- **Palette (dark):** page `#0b1020`, card `#131a2c`, primary `#f8fafc` with `#0b1020` foreground,
  link `#60a5fa`. Derived for this pack; not present in the source captures.
- **Typography:** Montserrat 400/500/600/700/900, self-hosted under `/public/fonts/montserrat`
  (SIL OFL 1.1, Latin subset); step ladder `11/12/13/14/16/18/20/24/30/36/48/56` px.
- **Geometry:** 12 px controls and cards, 16 px overlays, 9999 px pills; 1440 px wide container,
  72 px header.
- **Contrast:** 33/33 pairs in both modes; source link `#3b82f6` (3.68:1) and hairline `#e2e8f0`
  (1.23:1) are adjusted as documented in `docs/planning/BUNE-RETAIL-VISUAL-SPEC.md` §4.2.
- **Assets:** `public/images/theme/bune/hero-tv-cinematic.jpg` (rights cleared by the owner).

---

## 4. Adding a Bundled Theme Preset

A theme becomes selectable only when its preset CSS is generated and its ID is in the closed build-time
allowlist. Adding a preset therefore requires all of the following in one change:

1. Define a complete `ThemePreset` in `src/themes/presets.ts` or a bundled pack. Include all 64
   required colors in both modes and every shared §3.3 token family. Do not copy the old flat
   `light` / `dark` shape or the removed layout flags.
2. Register its ID and display name in `BUNDLED_THEME_OPTIONS` (`src/themes/types.ts`), add its preset
   to `BUNDLED_THEME_PRESETS` (`src/themes/preset-catalog.ts`), and if it is a pack with slots,
   add it to `BUNDLED_THEME_PACKS` (`src/themes/activate.ts`). The generator fails when the first two
   lists drift; a pack absent from the third is never activated, because `THEME_PACKS` selects a
   _bundled_ name and does not load from disk.
3. **A standalone preset must also be reachable at runtime.** `getThemePreset()` reads only
   `THEME_PRESETS` (`src/themes/presets.ts`) plus presets registered by an activated pack — it does
   _not_ read `BUNDLED_THEME_PRESETS`. A preset that exists only in the catalog therefore generates CSS
   and appears in the switcher while `activeTheme` silently resolves to `minimal-mono`. Keep standalone
   presets in `THEME_PRESETS` and update `tests/unit/theming.test.ts:19`, which pins the core registry
   keys. (A pack preset is different: it is reachable when the pack is named in `BUNDLED_THEME_PACKS`
   _and_ selected via `themePacks`/`THEME_PACKS`.)
4. Run `npm run theme:css`, then `npm run theme:check`; both preset validation and the gzip budget
   must pass.
5. `theme:import` validates a pack module; it does not write files, register it, or emit CSS. Do not
   set `activeThemeConfig.activeTheme` to an ID that has not been generated, allowlisted, and registered
   in a lookup the runtime actually reads (step 3).

## 5. Using Semantic Tokens in Components

Components consume tokens through the Tailwind utilities generated from `tailwind.config.ts`. The
mapping is Tailwind 3 compatible and uses CSS custom properties; color utilities resolve through RGB
channels to retain opacity support. Do not use palette classes, raw hex values, `dark:` variants, or
inline `style={{}}` for themeable values.

```tsx
import { Button } from "@/components/ui/button";

<section className="mx-auto max-w-page rounded-card border border-border-subtle bg-surface-card p-card-padding text-fg-default">
  <h2 className="font-display text-2xl font-semibold tracking-heading text-fg-default">
    A themed heading
  </h2>
  <Button>Primary Action</Button>
</section>;
```

A few names are worth stating exactly, because a near-miss compiles to nothing:

- Colours are `border-border-{subtle|default|strong|interactive|disabled|inverse}`,
  `text-status-{success|warning|error|info}-fg`, `ring-focus`, `ring-offset-focus-offset`.
- Solid status backgrounds (`bg-status-success`) are only legible with `text-fg-on-status`; tinted
  surfaces use `bg-status-*-bg` + `text-status-*-fg`.
- Typography: `text-3xs` … `text-6xl` come from the preset's 12-step scale, each paired with its
  leading; weight utilities are `font-{regular|normal|medium|semibold|bold|heading}`; letter spacing is
  `tracking-{tight|normal|wide|wider|heading}`. `font-heading` selects the heading **weight**, not a
  family; the families are `font-sans|font-display|font-serif|font-mono`, and `font-serif` aliases the
  display stack.

Interactive elements and form controls come from the atom library in `src/components/ui/`
(ISS-201) rather than hand-written class strings: a raw `<button>` or `<input>` repeats the design
decision and drifts from the focus/disabled/loading contract. The utilities above are what those atoms
consume, and are what a new atom should use. `src/components/ui/control-styles.ts` holds the shared
focus/disabled/geometry fragments; `src/lib/cn.ts` holds the token-aware `cn()` merge.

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
allowlists (`src/lib/theme-cookie.ts`) and renders `data-theme`, `data-mode`, and `data-density` on
`<html>`. With no valid `commerce_theme_mode` cookie the mode is **`light`**; `system` is an explicit
cookie value that follows `prefers-color-scheme`. Invalid **cookie** values fall back safely and produce a
server warning; an invalid configured `activeTheme` does not, because `getThemePreset()` maps it to
`minimal-mono` before the layout can see it.
The client `ThemeProvider`
updates the same attributes and persists only validated values. No token values are fetched or injected
at runtime.

`activateThemePacks()` registers only statically bundled packs, selected by `activeThemeConfig.themePacks`
or the `THEME_PACKS` env var. There are **two registries** in `src/themes/activate.ts`, and a name is
looked up in both:

- `BUNDLED_THEME_PACKS` — `ThemePack`s (token preset + optional slot overrides). Today:
  `{ "atelier-sample": … }` (tokens + 2 slots) and `{ "bune-retail": … }` (tokens + 1 slot).
- `BUNDLED_SCREEN_PACKS` — `CommerceScreensPack`s (screen overrides only, no token channel). Today:
  `{ "editorial-reference": … }` (LandingScreen + CatalogScreen).

Putting a screens pack in `BUNDLED_THEME_PACKS` (or vice versa) compiles but registers nothing, because
the loop reads each name out of the registry for its own type. The selected token preset must already
have generated CSS and an allowlisted ID, and a pack preset only becomes the default when its pack is
selected here. Screen packs do not implicitly add a token preset.

`globals.css` still carries a temporary block of legacy aliases (`--background`, `--primary`,
`--text-muted`, …) pointing at the semantic tokens so downstream copies do not break mid-migration. New
source must not use them; they are removed when ISS-205 completes.

### 5.1 Shipped slot wiring

Current wiring: `HeroSection`, `FeaturedGrid`, `FeaturedCategories`, `TrustStrip`, `BrandStory`,
`FaqPreview`, and `NewsletterSection` on the landing page; `ProductCard` in the catalog grid; plus
`PromoBar`, `Header`, `Footer`, and `CartDrawer` in the locale layout. All 14 declared
`StorefrontSlotName`s have a `<StoreSlot>` usage; `tests/unit/storefront-slot-usage.test.ts` enforces
that inventory (usage or an explicit `@slot-reserved` annotation). `SlotPropsMap` is keyed by
`StorefrontSlotName`.

`FooterSlotProps.policyLinks` entries carry an optional `labelKey` that resolves through the
`Navigation` catalog (`footerLinks.*`); `label` remains the untranslated fallback for consumers that do
not resolve i18n.

The locale layout resolves `PromoBar` and `CartDrawer` through `<StoreSlot>` using their typed
empty-props contracts. They are shared-shell slots, not regions inside `StorefrontTemplate`: the
localized root layout also wraps account/admin routes and retains Header/Footer, statutory identity,
consent, and overlays. This resolves DS-M02/DS-M03; the original audit evidence remains historical.

Three integrations are worth calling out:

- `ProductCard` is client-bound; its fallback lives in `src/components/catalog/product-card-slot.tsx`
  and receives only serializable product fields.
- `PdpMediaGallery` is resolved on the server and passed into the client PDP component as a React node.
  The fallback keeps the current letter placeholder; the stock badge stays client-side.
- `BookingSlotPicker` renders on `productType === "booking"` and wraps the existing client picker
  (`src/components/pdp/booking-slot-picker.tsx`) with the `{ variantId, durationMinutes }` slot contract.

### 5.2 Shipped screen wiring (ISS-204 defaults and slots)

All ten `<CommerceScreen>` route keys are wired: landing, catalog, product detail, checkout, order
confirmation, about, contact, FAQ, terms, privacy (terms and privacy render through
`LegalDocumentView`, which wraps the document in `TermsScreen`/`PrivacyScreen`).

- **Built-in defaults:** all ten keys resolve to a template in
  `src/components/surfaces/commerce-screen-defaults.tsx` — `StorefrontTemplate` for seven,
  `CheckoutTemplate` for checkout, `LegalTemplate` for terms and privacy. The default wraps
  **route-authored markup** and retains a stable `data-surface` marker in every state.
- **Override content:** `CommerceScreen` passes the route fallback to a registered override as
  `children` unless the route supplied an explicit children value. Institutional prop builders
  populate that body, and `OrderConfirmationScreenProps` also carries public `deliverables`
  metadata while `children` retain authorized download actions.
- **Pack overrides:** `LandingScreen` and `CatalogScreen` have bundled pack implementations
  (`src/themes/screens-packs/editorial-reference/index.ts`). The other eight do not need bundled
  overrides to satisfy the default-screen contract; pack coverage can grow independently.
- **States:** `SurfaceStateBoundary` accepts `ready|loading|empty|error|unauthorized` and
  `stateContent`. Catalog loading renders through `StorefrontTemplate`, and catalog results pass
  `empty` when no products match. `tests/integration/surfaces/storefront-contract.test.tsx` covers
  all ten defaults, state forwarding, slot overrides, and invariant source guards.

## Legal content boundary (ISS-125)

`FooterSlotProps.legalIdentity` is an optional, serializable public identity DTO resolved on the
server; new footers should render it rather than treating `storeConfig.brand` as legal authority.
Refunds and accessibility are included in `policyLinks`. Never import `config/legal.ts` or the DB
repository into a client theme component.

Privacy/Terms screen overrides receive safe legal content in `children`, not an HTML string. Preserve
the document/version/date; style the content without replacing it with hard-coded policies.
Draft/demo/fallback warnings are rendered outside the replaceable screen. The simplified privacy notice
is data for future consent surfaces, not a theme-owned policy. See `docs/domains/compliance.md`.

## Legal and checkout invariants (ISS-126)

MX statutory identity is rendered by the server layout **outside** the replaceable Footer slot. Do not
duplicate or hide it. The existing footer prop remains public server-resolved `LegalIdentity`; never
import DB/server-only config into a client slot. Unknown settings/DB failures retain an explicit
unavailable-identity region with pending fields, including cold starts; a theme cannot hide it or invent
configured identity. Review/integrity warnings remain outside Privacy/Terms screen replacement. A
mismatched published row uses safe immutable history/draft, not unchecked copy; archive restoration does
not silently republish.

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

## Verification map

| Claim                                                       | Where it is enforced                                                                                           |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Token completeness (all 64 colors, all families)            | `tests/unit/design-tokens.test.ts`                                                                             |
| Contrast (33 pairs × preset × mode)                         | `tests/unit/design-tokens.test.ts` via `src/themes/color-contrast.ts`                                          |
| Generated CSS freshness + gzip budget                       | `npm run theme:check`                                                                                          |
| Slot usage or reservation                                   | `tests/unit/storefront-slot-usage.test.ts`                                                                     |
| Screen default for every key                                | `tests/unit/commerce-screen-defaults.test.tsx`                                                                 |
| All 10 screen contracts, states, slot overrides, invariants | `tests/integration/surfaces/storefront-contract.test.tsx`                                                      |
| PDP controller split and region regression                  | `tests/unit/pdp-split.test.tsx`                                                                                |
| Palette-free admin/account/auth files                       | `tests/unit/surfaces/palette-gate.test.ts`                                                                     |
| Component manifest completeness                             | `tests/unit/component-catalog.test.ts`, `tests/unit/components/atom-contract.test.ts`, `npm run catalog:check` |
| Runtime attributes / no injected style                      | `tests/e2e/theme-token-contract.spec.ts` (needs a browser)                                                     |
| Full gate sweep                                             | `npm run verify` (needs Docker + a browser)                                                                    |

`catalog:check` is Gate 2b in `scripts/verify.sh` and Gate 2c in CI. `theme:check` remains a local
freshness check; the broader static gates and warn→error rollout remain ISS-207/#113 work. A green
local run is not a governance gate by itself.
