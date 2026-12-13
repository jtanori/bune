# Design System Specification — Tokens, Components & Surfaces

**Version:** 1.0.0 (Proposed)
**Status:** Authoritative standard once ADR-034 is accepted. Amends ADR-016 and supersedes the token-usage guidance in `THEMING_SPEC.md` §5.
**Related:** `docs/specs/THEMING_SPEC.md`, `docs/specs/PAGES_SPEC.md`, `docs/specs/ADMIN_SPEC.md`, `docs/planning/DESIGN-SYSTEM-AUDIT.md`, `docs/adr/ADR-034-component-surface-token-architecture.md`
**Scope:** every visual decision in `src/components/**`, `src/app/[locale]/**`, `src/themes/**`, `tailwind.config.ts`, and `src/app/globals.css`.

---

**ISS-213 admin session controls:** The users route composes the catalogued
`RevokeSessionsForm` around the existing Button and a localized native confirmation.
The server action owns authorization and mutation. This is not a new surface or
shared dialog contract; see `PAGES_SPEC.md` for the scope and revocation limit.

## 1. Purpose

This standard defines four things so that a merchant can change the look of the product **without editing components**, and so that every agent adds UI the same way:

1. **What a token is**, what must become a token, and the only vocabulary components may use.
2. **What a component is**, how atoms/molecules/organisms are separated, and the API rules every component follows.
3. **What a surface is**, how it differs from a route, and how regions/slots are contracted.
4. **How a theme pack changes the product safely**, and how the rules are verified.

It exists because the 2026-12-06 audit found the engine is sound but the contract is not implemented: four token vocabularies, 1,240 palette classes, zero `var(--…)` consumption, no atom layer, and six surfaces without contracts. This spec is the repair contract.

### 1.1 Non-goals

- Visual redesign. The migration must preserve the current look unless a finding explicitly says it is broken.
- Business logic, authz, data fetching, pricing, inventory, booking, legal content governance.
- Email/PDF/OG-image rendering (separate token export may follow).
- Multi-tenant per-store branding (future; see §10).
- A component explorer or Figma pipeline (see §10).

### 1.2 Relationship to existing documents

| Document                 | Relationship                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------- |
| ADR-016                  | Accepted; its token _idea_ stands. Its consequence (“edit CSS variables in `globals.css`”) is superseded by §3.     |
| `THEMING_SPEC.md`        | Layer model and slot/screen registries stand. Its inline-style examples (§5) and token names are replaced by §3–§5. |
| `PAGES_SPEC.md`          | Page/route behavior stands. Region maps in §5 are the component-level complement.                                   |
| `ADMIN_SPEC.md`          | Access rules stand. §5.6 defines the admin surface contract.                                                        |
| `ADR-030`                | Doc-Touch Matrix is extended to require this spec and the audit for theming/component changes.                      |
| `DESIGN-SYSTEM-AUDIT.md` | Findings `DS-*` are the evidence and roadmap for this spec.                                                         |

---

## 2. Layer model

```text
Route (page.tsx)                 data · auth · actions · redirects · metadata
  └─ Surface (screen/template)   layout · region order · contract · states
       └─ Region (slot)          replaceable area with typed props
            └─ Organism          section-level UI, domain-agnostic props
                 └─ Molecule     one interaction/unit
                      └─ Atom    one element
                           └─ Token   visual decision
```

**Hard rules**

1. A lower layer must never import from a higher layer.
2. An atom/molecule/organism must not import `@/modules/*`, `@/app/*`, `@/infrastructure/*`, `@/config/legal`, `next/headers`, env, or the DB.
3. Only a **route** may fetch data, check auth, redirect, or call a service.
4. Only a **surface** may compose regions into a page layout.
5. Only a **theme pack** may replace a surface or region. A component never reads a theme object to decide layout.
6. A visual decision that appears twice must be a token; a UI unit that appears twice must be a component.

### 2.1 Decision tests

| Question                                                                                                     | If yes                                       | If no     |
| ------------------------------------------------------------------------------------------------------------ | -------------------------------------------- | --------- |
| Is it a value (color, size, space, shadow, duration, width) that changes appearance without changing markup? | **Token** (§3)                               | continue  |
| Does it render one element/trivial composite with no domain type?                                            | **Atom** (§4.2)                              | continue  |
| Does it combine atoms into one interaction with a small prop surface?                                        | **Molecule** (§4.3)                          | continue  |
| Is it a section with a stable, replaceable contract?                                                         | **Organism** (§4.4)                          | continue  |
| Does it own page layout, region order, and states, without data/auth?                                        | **Surface** (§5)                             | **Route** |
| Does it fetch, authorize, mutate, or redirect?                                                               | **Route/service**, never a component/surface | —         |
| Is it copy, navigation, policy, or merchant content?                                                         | **Config/i18n/CMS**, never a token           | —         |

### 2.2 Promotion and demotion

- Start page-local. Promote to a molecule/organism on the **second** real use, not the first.
- Stabilize after it has a typed contract, tests, and a manifest entry.
- Demote or delete if it has one consumer and no contract; do not keep “just in case” abstractions.
- Deprecate with a one-release alias and a `@deprecated` note; never delete a public component or token in the same release that introduces its replacement.

---

## 3. Token standard

### 3.1 Three tiers

| Tier          | Prefix            | Who consumes it           | Example                                           |
| ------------- | ----------------- | ------------------------- | ------------------------------------------------- |
| **Primitive** | `--ref-*`         | Theme presets only        | `--ref-neutral-900: #171717`                      |
| **Semantic**  | `--{family}-*`    | Components (via Tailwind) | `--surface-card`, `--fg-muted`, `--border-subtle` |
| **Component** | `--{component}-*` | One component only        | `--button-primary-bg`, `--table-row-height`       |

**Alias rule:** component → semantic → primitive. A component token must resolve to a semantic token; a semantic token may resolve to a primitive or a literal. A component must never consume a primitive directly.

**Naming rule:** `--{family}-{role}[-{variant}][-{state}]`, lowercase kebab-case. States are `hover`, `active`, `selected`, `disabled`, `focus`. Use `-fg` for “foreground on this surface”, never `-on` or `-text`. Never put `color` in a token name.

### 3.2 Color format and alpha

- **Authoring format:** opaque colors are `#rrggbb`; translucent colors are `#rrggbbaa`. `rgb()`/`hsl()` and 3-digit hex are accepted by the importer and normalized with a warning.
- **Emission:** every color token emits **two** CSS variables:
  - `--surface-card: #ffffff;` (raw, for CSS/SVG/inline data)
  - `--surface-card-rgb: 255 255 255;` (space-separated channels, for Tailwind alpha)
- **Tailwind mapping:** `rgb(var(--surface-card-rgb) / <alpha-value>)`, so `bg-surface-card/80` works.
- **Translucent tokens** (`#rrggbbaa`) do not get a usable `-rgb` companion; components must use the raw token via a dedicated utility or arbitrary value. Document the exception; prefer separate opaque tokens for overlays.
- **No component may use a hex value or a palette class.** The only hex values in the repository are in `src/themes/presets.ts`, theme pack token files, SVG assets, and generated CSS.

### 3.3 Required token inventory (v1)

#### Surface

| Token              | Role                          |
| ------------------ | ----------------------------- |
| `surface-page`     | Page background               |
| `surface-card`     | Card/panel background         |
| `surface-elevated` | Raised panel/menu background  |
| `surface-sunken`   | Inset/well background         |
| `surface-muted`    | Subtle section background     |
| `surface-inverse`  | High-contrast inverse section |
| `surface-overlay`  | Modal/drawer background       |
| `surface-hover`    | Hover overlay on a surface    |
| `surface-selected` | Selected row/item overlay     |
| `surface-disabled` | Disabled control/surface      |
| `surface-nav`      | Navigation/sidebar surface    |

#### Foreground

| Token                       | Role                         |
| --------------------------- | ---------------------------- |
| `fg-default`                | Primary text                 |
| `fg-muted`                  | Secondary text               |
| `fg-subtle`                 | Tertiary text/placeholder    |
| `fg-inverse`                | Text on inverse surfaces     |
| `fg-on-brand`               | Text/icons on brand color    |
| `fg-on-status`              | Text/icons on a status color |
| `fg-link` / `fg-link-hover` | Links                        |
| `fg-disabled`               | Disabled text                |
| `fg-nav`                    | Default navigation text      |

#### Brand / action

| Token                                                            | Role                         |
| ---------------------------------------------------------------- | ---------------------------- |
| `brand-primary` / `brand-primary-hover` / `brand-primary-active` | Primary action states        |
| `brand-primary-fg`                                               | Foreground on primary        |
| `brand-accent` / `brand-accent-fg`                               | Accent action/highlight      |
| `action-secondary` / `action-secondary-fg`                       | Lower-emphasis filled action |
| `action-ghost-hover`                                             | Ghost hover surface          |

#### Status

For each of `success`, `warning`, `error`, `info`:

| Token               | Role                                     |
| ------------------- | ---------------------------------------- |
| `status-{x}`        | Base color (icon/border/text on neutral) |
| `status-{x}-bg`     | Tinted background                        |
| `status-{x}-border` | Tinted border                            |
| `status-{x}-fg`     | Text/icon on `status-{x}-bg`             |

Plus `selection-bg`, `selection-fg`.

#### Border / focus / overlay

| Token                | Role                       |
| -------------------- | -------------------------- |
| `border-subtle`      | Dividers, card borders     |
| `border-default`     | Default control border     |
| `border-strong`      | Emphasized border          |
| `border-interactive` | Hover/active/focus border  |
| `border-disabled`    | Disabled border            |
| `border-inverse`     | Border on inverse surfaces |
| `focus-ring`         | Focus ring color           |
| `focus-ring-offset`  | Ring offset color          |
| `overlay-backdrop`   | Modal backdrop             |

#### Data / skeleton / chart

| Token                                  | Role                      |
| -------------------------------------- | ------------------------- |
| `skeleton-base` / `skeleton-highlight` | Loading placeholders      |
| `chart-1` … `chart-5`                  | Data visualization series |

#### Typography

| Family       | Tokens                                                                                                                                                                                                                          |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Families     | `font-sans`, `font-display`, `font-mono`                                                                                                                                                                                        |
| Size scale   | `text-3xs` (10px), `text-2xs` (11px), `text-xs` (12px), `text-sm` (14px), `text-base` (16px), `text-lg` (18px), `text-xl` (20px), `text-2xl` (24px), `text-3xl` (30px), `text-4xl` (36px), `text-5xl` (48px), `text-6xl` (60px) |
| Line heights | `text-{size}-leading` for every size                                                                                                                                                                                            |
| Weights      | `weight-regular` (400), `weight-medium` (500), `weight-semibold` (600), `weight-bold` (700)                                                                                                                                     |
| Tracking     | `tracking-tight`, `tracking-normal`, `tracking-wide`, `tracking-wider`                                                                                                                                                          |
| Leading      | `leading-tight`, `leading-snug`, `leading-normal`, `leading-relaxed`                                                                                                                                                            |
| Prose        | `prose-max-width`                                                                                                                                                                                                               |

A preset names font families; the app owns the files. Self-host licensed faces with relative
`@font-face` sources in `src/app/globals.css` so the production build versions immutable assets.
Changing bytes behind the same immutable URL can leave returning visitors on an old subset.
Check rendered glyphs in every supported locale, not just `document.fonts.ready`.

#### Spacing

| Group     | Tokens                                                                                                                                                           |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Primitive | `space-0,1,2,3,4,5,6,8,10,12,16,20,24`                                                                                                                           |
| Semantic  | `space-page-x`, `space-page-y`, `space-section`, `space-stack`, `space-inline`, `space-card`, `space-field`, `space-control-x`, `space-table-x`, `space-table-y` |

#### Shape

| Group          | Tokens                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Radii          | `radius-none`, `radius-xs`, `radius-sm`, `radius-md`, `radius-lg`, `radius-xl`, `radius-2xl`, `radius-full` |
| Semantic radii | `radius-control`, `radius-card`, `radius-overlay`, `radius-pill`                                            |
| Widths         | `border-width-0`, `border-width-1`, `border-width-2`, `border-width-control`                                |
| Focus          | `ring-width`, `ring-offset`                                                                                 |

#### Elevation

`shadow-xs`, `shadow-sm`, `shadow-md`, `shadow-lg`, `shadow-xl`, `shadow-overlay`.

#### Motion

| Group    | Tokens                                                                                              |
| -------- | --------------------------------------------------------------------------------------------------- |
| Duration | `duration-instant` (0ms), `duration-fast` (120ms), `duration-base` (180ms), `duration-slow` (280ms) |
| Easing   | `ease-standard`, `ease-emphasized`, `ease-exit`                                                     |

`prefers-reduced-motion: reduce` must collapse all non-essential transitions/animations to `duration-instant` in the base layer.

#### Layout

| Token                                                                                                      | Role                   |
| ---------------------------------------------------------------------------------------------------------- | ---------------------- |
| `container-narrow` (48rem), `container-default` (64rem), `container-wide` (80rem), `container-full` (100%) | Page widths            |
| `gutter-x`                                                                                                 | Page horizontal gutter |
| `header-height`                                                                                            | Sticky header offset   |
| `z-sticky` (10), `z-overlay` (40), `z-modal` (50), `z-toast` (60)                                          | Stacking scale         |

Breakpoints remain in `tailwind.config.ts` (Tailwind v3 has no CSS-variable breakpoints). They are the only non-token geometry allowed.

#### Component geometry

| Token                     | Role                        |
| ------------------------- | --------------------------- |
| `control-height-sm/md/lg` | Button/input/select heights |
| `control-padding-x`       | Horizontal control padding  |
| `card-padding`            | Card content padding        |
| `table-row-height`        | Table row height            |
| `badge-height`            | Badge/pill height           |
| `dialog-width-sm/md/lg`   | Dialog/sheet widths         |
| `icon-sm/md/lg`           | Icon sizes                  |
| `avatar-sm/md/lg`         | Avatar sizes                |
| `skeleton-radius`         | Skeleton corner radius      |

#### Density

`[data-density="compact"]` overrides component-geometry tokens (control heights, card/table spacing) without changing markup. Default is `comfortable`. Admin may request compact; the storefront stays comfortable.

**Preset representation:** semantic colors are stored in `ThemePreset.tokens.semantic.colors.light` and `.dark`. Typography, spacing, shape, elevation, motion, and layout token values are mode-independent; component geometry is complete for both `density.comfortable` and `density.compact`. The generated CSS emits the shared families in each theme block, and the color families in the light/dark selectors. ISS-200 removed the legacy root `ThemePreset.layout` composition field; the §3.3 container/gutter/header/z-index values live in `ThemePreset.layoutTokens`. Presets never hide or reorder surface regions; use slot/screen packs for composition.

### 3.4 Tailwind mapping (v3-compatible)

The repository is on Tailwind 3.4.17. Tailwind 4’s `@theme` is a later migration (see §10); the token contract is designed to survive it.

```ts
// tailwind.config.ts (shape, not the full file)
const rgb = (name: string) => `rgb(var(--${name}-rgb) / <alpha-value>)`;

export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        surface: {
          page: rgb("surface-page"),
          card: rgb("surface-card"),
          elevated: rgb("surface-elevated"),
          sunken: rgb("surface-sunken"),
          muted: rgb("surface-muted"),
          inverse: rgb("surface-inverse"),
          overlay: rgb("surface-overlay"),
          hover: rgb("surface-hover"),
          selected: rgb("surface-selected"),
          disabled: rgb("surface-disabled"),
          nav: rgb("surface-nav"),
        },
        fg: {
          DEFAULT: rgb("fg-default"),
          default: rgb("fg-default"),
          muted: rgb("fg-muted"),
          subtle: rgb("fg-subtle"),
          inverse: rgb("fg-inverse"),
          "on-brand": rgb("fg-on-brand"),
          "on-status": rgb("fg-on-status"),
          link: rgb("fg-link"),
          "link-hover": rgb("fg-link-hover"),
          disabled: rgb("fg-disabled"),
          nav: rgb("fg-nav"),
        },
        brand: {
          primary: {
            DEFAULT: rgb("brand-primary"),
            hover: rgb("brand-primary-hover"),
            active: rgb("brand-primary-active"),
            fg: rgb("brand-primary-fg"),
          },
          accent: { DEFAULT: rgb("brand-accent"), fg: rgb("brand-accent-fg") },
        },
        action: {
          secondary: { DEFAULT: rgb("action-secondary"), fg: rgb("action-secondary-fg") },
          ghost: { hover: rgb("action-ghost-hover") },
        },
        status: {
          success: {
            DEFAULT: rgb("status-success"),
            bg: rgb("status-success-bg"),
            border: rgb("status-success-border"),
            fg: rgb("status-success-fg"),
          },
          warning: {
            DEFAULT: rgb("status-warning"),
            bg: rgb("status-warning-bg"),
            border: rgb("status-warning-border"),
            fg: rgb("status-warning-fg"),
          },
          error: {
            DEFAULT: rgb("status-error"),
            bg: rgb("status-error-bg"),
            border: rgb("status-error-border"),
            fg: rgb("status-error-fg"),
          },
          info: {
            DEFAULT: rgb("status-info"),
            bg: rgb("status-info-bg"),
            border: rgb("status-info-border"),
            fg: rgb("status-info-fg"),
          },
        },
        border: {
          DEFAULT: rgb("border-default"),
          subtle: rgb("border-subtle"),
          strong: rgb("border-strong"),
          interactive: rgb("border-interactive"),
          disabled: rgb("border-disabled"),
          inverse: rgb("border-inverse"),
        },
        focus: {
          DEFAULT: rgb("focus-ring"),
          ring: rgb("focus-ring"),
          offset: rgb("focus-ring-offset"),
        },
        overlay: { backdrop: rgb("overlay-backdrop") },
        skeleton: { base: rgb("skeleton-base"), highlight: rgb("skeleton-highlight") },
        chart: {
          1: rgb("chart-1"),
          2: rgb("chart-2"),
          3: rgb("chart-3"),
          4: rgb("chart-4"),
          5: rgb("chart-5"),
        },
        selection: { bg: rgb("selection-bg"), fg: rgb("selection-fg") },
      },
      borderRadius: {
        DEFAULT: "var(--radius-md)",
        none: "var(--radius-none)",
        xs: "var(--radius-xs)",
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
        xl: "var(--radius-xl)",
        "2xl": "var(--radius-2xl)",
        full: "var(--radius-full)",
        control: "var(--radius-control)",
        card: "var(--radius-card)",
        overlay: "var(--radius-overlay)",
        pill: "var(--radius-pill)",
        skeleton: "var(--skeleton-radius)",
      },
      borderWidth: {
        DEFAULT: "var(--border-width-1)",
        0: "var(--border-width-0)",
        1: "var(--border-width-1)",
        2: "var(--border-width-2)",
        control: "var(--border-width-control)",
      },
      ringWidth: {
        DEFAULT: "var(--ring-width)",
        0: "var(--border-width-0)",
        1: "var(--border-width-1)",
        2: "var(--ring-width)",
      },
      ringOffsetWidth: {
        DEFAULT: "var(--ring-offset)",
        0: "var(--border-width-0)",
        1: "var(--border-width-1)",
        2: "var(--ring-offset)",
      },
      boxShadow: {
        DEFAULT: "var(--shadow-sm)",
        xs: "var(--shadow-xs)",
        sm: "var(--shadow-sm)",
        md: "var(--shadow-md)",
        lg: "var(--shadow-lg)",
        xl: "var(--shadow-xl)",
        overlay: "var(--shadow-overlay)",
        focus: "0 0 0 var(--ring-width) var(--focus-ring)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        display: ["var(--font-display)"],
        serif: ["var(--font-display)"],
        mono: ["var(--font-mono)"],
      },
      fontSize: {
        "3xs": ["var(--text-3xs)", { lineHeight: "var(--text-3xs-leading)" }],
        "2xs": ["var(--text-2xs)", { lineHeight: "var(--text-2xs-leading)" }],
        xs: ["var(--text-xs)", { lineHeight: "var(--text-xs-leading)" }],
        sm: ["var(--text-sm)", { lineHeight: "var(--text-sm-leading)" }],
        base: ["var(--text-base)", { lineHeight: "var(--text-base-leading)" }],
        lg: ["var(--text-lg)", { lineHeight: "var(--text-lg-leading)" }],
        xl: ["var(--text-xl)", { lineHeight: "var(--text-xl-leading)" }],
        "2xl": ["var(--text-2xl)", { lineHeight: "var(--text-2xl-leading)" }],
        "3xl": ["var(--text-3xl)", { lineHeight: "var(--text-3xl-leading)" }],
        "4xl": ["var(--text-4xl)", { lineHeight: "var(--text-4xl-leading)" }],
        "5xl": ["var(--text-5xl)", { lineHeight: "var(--text-5xl-leading)" }],
        "6xl": ["var(--text-6xl)", { lineHeight: "var(--text-6xl-leading)" }],
      },
      fontWeight: {
        regular: "var(--weight-regular)",
        normal: "var(--weight-regular)",
        medium: "var(--weight-medium)",
        semibold: "var(--weight-semibold)",
        bold: "var(--weight-bold)",
        heading: "var(--heading-weight)",
      },
      letterSpacing: {
        tight: "var(--tracking-tight)",
        normal: "var(--tracking-normal)",
        wide: "var(--tracking-wide)",
        wider: "var(--tracking-wider)",
        heading: "var(--heading-tracking)",
      },
      lineHeight: {
        tight: "var(--leading-tight)",
        snug: "var(--leading-snug)",
        normal: "var(--leading-normal)",
        relaxed: "var(--leading-relaxed)",
      },
      spacing: {
        gutter: "var(--gutter-x)",
        "0": "var(--space-0)",
        "1": "var(--space-1)",
        "2": "var(--space-2)",
        "3": "var(--space-3)",
        "4": "var(--space-4)",
        "5": "var(--space-5)",
        "6": "var(--space-6)",
        "8": "var(--space-8)",
        "10": "var(--space-10)",
        "12": "var(--space-12)",
        "16": "var(--space-16)",
        "20": "var(--space-20)",
        "24": "var(--space-24)",
        "page-x": "var(--space-page-x)",
        "page-y": "var(--space-page-y)",
        section: "var(--space-section)",
        stack: "var(--space-stack)",
        inline: "var(--space-inline)",
        card: "var(--space-card)",
        field: "var(--space-field)",
        control: "var(--space-control-x)",
        "control-x": "var(--space-control-x)",
        "control-padding": "var(--control-padding-x)",
        "card-padding": "var(--card-padding)",
        "table-x": "var(--space-table-x)",
        "table-y": "var(--space-table-y)",
      },
      maxWidth: {
        narrow: "var(--container-narrow)",
        default: "var(--container-default)",
        wide: "var(--container-wide)",
        full: "var(--container-full)",
        page: "var(--container-wide)",
        content: "var(--container-default)",
        prose: "var(--prose-max-width)",
        "dialog-sm": "var(--dialog-width-sm)",
        "dialog-md": "var(--dialog-width-md)",
        "dialog-lg": "var(--dialog-width-lg)",
      },
      width: {
        "icon-sm": "var(--icon-sm)",
        "icon-md": "var(--icon-md)",
        "icon-lg": "var(--icon-lg)",
        "avatar-sm": "var(--avatar-sm)",
        "avatar-md": "var(--avatar-md)",
        "avatar-lg": "var(--avatar-lg)",
      },
      height: {
        header: "var(--header-height)",
        "control-sm": "var(--control-height-sm)",
        "control-md": "var(--control-height-md)",
        "control-lg": "var(--control-height-lg)",
        "table-row": "var(--table-row-height)",
        badge: "var(--badge-height)",
        "icon-sm": "var(--icon-sm)",
        "icon-md": "var(--icon-md)",
        "icon-lg": "var(--icon-lg)",
        "avatar-sm": "var(--avatar-sm)",
        "avatar-md": "var(--avatar-md)",
        "avatar-lg": "var(--avatar-lg)",
      },
      zIndex: {
        sticky: "var(--z-sticky)",
        overlay: "var(--z-overlay)",
        modal: "var(--z-modal)",
        toast: "var(--z-toast)",
      },
      transitionDuration: {
        instant: "var(--duration-instant)",
        fast: "var(--duration-fast)",
        base: "var(--duration-base)",
        slow: "var(--duration-slow)",
      },
      transitionTimingFunction: {
        standard: "var(--ease-standard)",
        emphasized: "var(--ease-emphasized)",
        exit: "var(--ease-exit)",
      },
    },
  },
} satisfies Config;
```

**Notes**

- `border-border-subtle` is intentional (color family `border`, role `subtle`). Do not add top-level `subtle` colors.
- `text-fg-default` and `text-fg-muted` replace `text-zinc-900` and `text-zinc-500`.
- `bg-status-success-bg` / `text-status-success-fg` replace `bg-emerald-50 text-emerald-700`.
- Raw `rounded-md`, `shadow-sm`, `text-[10px]`, `max-w-7xl`, `px-4` are forbidden in components after migration; use the semantic utilities above.
- `dark:` variants are forbidden. Mode is handled by tokens, not by per-component overrides.

### 3.5 Mode and runtime contract

`<html>` carries three attributes, rendered by the server from deployment configuration and
allowlisted cookies. The Bune deployment pins only the preset, globally (not just on home):

```html
<html lang="en" data-theme="bune-retail" data-mode="light" data-density="comfortable"></html>
```

| Attribute      | Values                    | Resolution                                                                                                                          |
| -------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `data-theme`   | a known preset/pack id    | Bune pin first; otherwise `commerce_theme` cookie, then selected preset or core fallback.                                           |
| `data-mode`    | `light`, `dark`, `system` | Server reads `commerce_theme_mode`; **default `light`**. `system` is an explicit value; CSS resolves it via `prefers-color-scheme`. |
| `data-density` | `comfortable`, `compact`  | Server reads `commerce_theme_density`; default `comfortable`; admin surfaces may set compact.                                       |

**No inline `<style>` and no inline theme script.** The generated CSS contains all presets, and `color-scheme` is declared per block. This is CSP-safe (ISS-161) and flash-free (no FOUC), because the server renders the correct attributes in the first HTML byte.

**Generated CSS shape**

```css
/* src/themes/generated/themes.css — do not edit by hand */
:root,
:root[data-theme="minimal-mono"][data-mode="light"],
:root[data-theme="minimal-mono"][data-mode="system"] {
  color-scheme: light;
  --surface-page: #ffffff;
  --surface-page-rgb: 255 255 255;
  /* … all tokens … */
}

:root[data-theme="minimal-mono"][data-mode="dark"] {
  color-scheme: dark;
  --surface-page: #0a0a0a;
  --surface-page-rgb: 10 10 10;
  /* … all tokens … */
}

@media (prefers-color-scheme: dark) {
  :root[data-theme="minimal-mono"][data-mode="system"] {
    color-scheme: dark;
    /* … dark tokens … */
  }
}

/* one block per bundled theme/pack; identical structure */
```

**ThemeProvider** becomes a small client context for the switcher only:

```ts
interface ThemeContextValue {
  themeId: string;
  mode: "light" | "dark" | "system";
  density: "comfortable" | "compact";
  availableThemes: Array<{ id: string; name: string }>;
  setThemeId(id: string): void; // writes data-theme + cookie only for an available preset
  setMode(mode: "light" | "dark" | "system"): void;
  setDensity(density: "comfortable" | "compact"): void;
}
```

It **must not** generate CSS, read `localStorage` during render, or hold the only copy of the active theme. The server resolution is authoritative. A pinned deployment supplies only its own preset in
`availableThemes`; conflicting cookies never change the pin. Mode and density are independent.
`THEME_PACKS=none` restores the unpinned allowlist and pack-free defaults after restart.

### 3.6 Build pipeline

1. `src/themes/presets.ts` exports the three core presets.
2. `src/themes/preset-catalog.ts` combines them with presets exported by the bundled packs.
3. `scripts/generate-theme-css.ts` validates every preset and writes `src/themes/generated/themes.css`.
4. The root layout imports `globals.css` and `themes.css` once.
5. `npm run theme:check` (equivalent to `npm run theme:css -- --check`) fails if the generated file is stale or exceeds its gzip budget.
6. `npm run theme:import -- <path>` validates only. Register the pack explicitly and regenerate
   with `npm run theme:css` (§6.3).

**Budget:** 15 KiB gzip for the three core presets plus 5 KiB per additional pack preset, checked
on the combined output. No runtime theme CSS request.

### 3.7 Contrast and completeness

Every preset/pack must satisfy:

- all required tokens present in both `light` and `dark`;
- no empty values;
- text pairs ≥ 4.5:1 (`fg-default`/`surface-page`, `fg-muted`/`surface-page`, `fg-default`/`surface-card`, `fg-muted`/`surface-card`, `fg-on-brand`/`brand-primary`, `*-fg`/`*-bg`);
- UI/large-text pairs ≥ 3:1 (`border-default`/`surface-page`, `focus-ring`/`surface-page`, `border-interactive`/`surface-page`);
- status pairs validated for each status;
- automated in `tests/unit/design-tokens.test.ts` (`REQUIRED_THEME_CONTRAST_PAIRS`, **33 pairs**) for
  every bundled preset in both modes, including the two pack presets. Validate a new pack before
  bundling with `theme:import`.

**What must become a token**

| Candidate                                                | Token                                                                                                                  |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| A color that appears in two components                   | semantic color token                                                                                                   |
| A spacing value used for a recurring layout rhythm       | semantic spacing token                                                                                                 |
| A radius/shadow used by a component family               | semantic shape/elevation token                                                                                         |
| A duration/easing used by more than one transition       | motion token                                                                                                           |
| A page width/gutter repeated across surfaces             | layout token                                                                                                           |
| A control/table/card geometry repeated across components | geometry token in `density.comfortable`/`density.compact` (component _colour_ tokens may only alias a semantic colour) |
| A one-off decorative value used once                     | not a token; keep it local or delete it                                                                                |
| Copy, labels, URLs, nav items, policy values             | not a token (config/i18n)                                                                                              |

---

## 4. Component standard

### 4.1 File layout and naming

```text
src/components/
  ui/          shared atoms (button.tsx, input.tsx, field.tsx, card.tsx, badge.tsx, alert.tsx, …)
  surfaces/    surface contracts and default screen/template implementations
  cart/ catalog/ pdp/ layout/ sections/ compliance/ consent/ account/ booking/
               domain-scoped molecules and organisms in the established owning area
```

The manifest records the component layer; the filesystem follows the existing domain or surface
ownership. Keep shared atoms in `ui/`. Do not create new `patterns/` or `blocks/` directories just to
mirror the molecule/organism layer names.

- File names are kebab-case; exports are PascalCase.
- No barrel `index.ts` for components (keeps client/server boundaries explicit).
- One component per file; subcomponents may live in the same file only if they are private.
- Co-locate tests: `button.test.tsx` next to `button.tsx`, or in `tests/unit/components/` (choose one and keep it).
- A component over **250 lines** must be split; a page over **250 lines** must extract a surface or organism.

### 4.2 Atoms

**Definition:** one element or a trivial composite. No domain types, no data, no route awareness, no i18n lookups.

**Required API shape**

```ts
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "accent" | "secondary" | "outline" | "ghost" | "destructive" | "link";
  size?: "sm" | "md" | "lg" | "icon";
  loading?: boolean;
  asChild?: boolean;
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
}
```

**Rules**

1. `type` defaults to `"button"` on Button (never an accidental form submit).
2. `className` is merged last with `cn()`; never concatenate conditional strings.
3. Forward `...rest` to the root element; do not leak unknown props.
4. `disabled` and `loading` both set `aria-disabled`/`aria-busy`; loading blocks activation but keeps focus.
5. `asChild` clones a single child (link/button) and merges props; do not support `as` strings.
6. `data-slot="<name>"`, `data-variant`, `data-size`, `data-state` are always present for styling/testing.
7. No `useTranslations`, `useParams`, `useRouter`, `fetch`, or server imports.
8. No `style={{…}}` except for truly dynamic geometry (progress width, chart coordinates); never colors/spacing.
9. Every visual value comes from a token utility. No palette classes, no hex, no arbitrary colors.
10. Focus is never removed without a visible replacement; use `focus-visible:ring-2 focus-visible:ring-focus` and `focus-visible:ring-offset-2`.

**Atom inventory (v1)**

| Atom                                                              | Variants / notes                                                         |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `Button`                                                          | primary/secondary/outline/ghost/destructive/link; sm/md/lg/icon; loading |
| `IconButton`                                                      | `aria-label` required; size icon-sm/md/lg                                |
| `Input`                                                           | text/email/password/number/search; invalid; start/end adornment          |
| `Textarea`                                                        | rows, invalid, resize                                                    |
| `Select`                                                          | native select first; custom listbox later                                |
| `Checkbox` / `Radio` / `Switch`                                   | label association, invalid, disabled                                     |
| `Label`                                                           | required indicator, `htmlFor`                                            |
| `Field`                                                           | label + control + hint + error; owns `id`/`aria-describedby`             |
| `FieldError` / `HelpText`                                         | live region for errors                                                   |
| `Card`                                                            | surface, padding, interactive/selected                                   |
| `Badge` / `StatusBadge` / `StockBadge` / `SaleBadge`              | tone + size                                                              |
| `Alert`                                                           | tone, title, action, dismissible                                         |
| `Spinner` / `Skeleton`                                            | size, label for screen readers                                           |
| `Separator` / `AspectRatio` / `VisuallyHidden`                    | utilities                                                                |
| `Money` / `Price`                                                 | formatted integer minor units; locale + currency                         |
| `Kbd` / `Avatar` / `Progress`                                     | future-ready                                                             |
| `Table` primitives                                                | `Table`, `THead`, `TBody`, `TR`, `TH`, `TD`, `Caption`                   |
| `Dialog` / `Sheet` / `Popover` / `Tooltip` / `Tabs` / `Accordion` | behavior-heavy; adopt a headless primitive (see §10)                     |
| `EmptyState` / `ErrorState`                                       | icon, title, description, action                                         |
| `PageHeader`                                                      | title, description, actions, breadcrumbs                                 |

**Implemented inventory (ISS-201).** Every row above that is not behaviour-heavy is built under
`src/components/ui/` with a manifest entry and unit tests; the catalog is the record. Where the
implementation makes a decision this section left open, it is recorded here:

| Decision                   | What the atoms do                                                                                                                                                                                                                                                                                                                                |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Loading and focus          | `Button`/`IconButton` set `aria-busy` + `aria-disabled` for `loading` and **never** the native `disabled` attribute. A native `disabled` blurs the control the moment a request starts; the guard intercepts activation instead, so focus survives. Only an explicit `disabled` prop sets `disabled` and removes the control from the tab order. |
| `asChild` merging          | A single child is cloned; `className` merges through `cn()`, the owner's handler runs first, and `preventDefault()` stops the child's handler. That is how a loading button blocks an `asChild` link without unmounting it.                                                                                                                      |
| `aria-invalid` on `Radio`  | Not rendered. `aria-invalid` is not supported on `role="radio"`; the error belongs to the group. `Radio` shows the error border and `data-state="invalid"`, and callers pair it with a `fieldset`/`radiogroup`.                                                                                                                                  |
| `Select`                   | Stays native. A custom listbox is behaviour-heavy and waits for the headless-primitive decision.                                                                                                                                                                                                                                                 |
| `Alert` liveness           | `live="polite"` renders `role="status"`, `live="assertive"` renders `role="alert"`, `live="off"` renders no live region (static content must not be re-announced).                                                                                                                                                                               |
| `Table` naming             | `caption` or `aria-label`/`aria-labelledby` is required in practice: the primitive reports `data-labelled="false"` when neither is present so a test can catch an unnamed table.                                                                                                                                                                 |
| `Money` and §4.8           | The formatter lives in `src/lib/money.ts` because an atom may not import `@/modules/*`; `@/modules/pricing/calculator` re-exports it so there is still exactly one implementation.                                                                                                                                                               |
| `cn()` and token utilities | `cn()` extends tailwind-merge with the §3.4 value families; stock tailwind-merge does not know `shadow-overlay`, `max-w-prose`, or `h-control-md`, and would emit both sides of a conflict.                                                                                                                                                      |
| Molecule placement         | `EmptyState`, `ErrorState`, and `PageHeader` are molecules by §2.1, so the manifest records `layer: "molecule"` even though their files are in `ui/`. The layer is metadata, not a directory; molecules and organisms use the existing domain or surface folder that owns the role.                                                              |

`Button`'s `accent` variant pairs `brandAccent` with `brandAccentFg`; the regular primary
continues to use `brandPrimary` with `fgOnBrand`. Use `ProductPhoto` for a contained public product
upload in a positioned, sized media well. Do not encode catalog selection in an image component
or a pack. Use `Money` for current/comparison amounts and one accessible action per card.

### 4.3 Molecules

**Definition:** 2–7 atoms forming one interaction/unit. May use domain-agnostic types; must not fetch.

| Molecule                           | Composition                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------------- |
| `PriceBlock`                       | Money + compare-at + discount badge                                               |
| `QuantityStepper`                  | IconButton + Input + IconButton                                                   |
| `CartLine`                         | image + title + variant + PriceBlock + stepper + remove                           |
| `OrderSummary`                     | line items + totals + shipping + tax + discount                                   |
| `AddressBlock`                     | name + lines + country + edit action                                              |
| `ConsentGroup`                     | Checkbox + PolicyLink + error                                                     |
| `PolicyLink`                       | link + external icon + locale-aware href                                          |
| `StatusBanner`                     | Alert + action + dismiss                                                          |
| `PaginationBar`                    | prev/next + page numbers + page size                                              |
| `DataTableToolbar`                 | search + filters + bulk actions + column visibility                               |
| `EmptyState` / `ErrorState`        | icon + title + description + action                                               |
| `LocaleSwitcher` / `ThemeSwitcher` | select/toggle + persistence                                                       |
| `Stepper`                          | steps + current + completed                                                       |
| `Breadcrumbs`                      | trail + current                                                                   |
| `FileUpload`                       | dropzone + file list + errors — implemented as `ImageDropzone` (§5.4.1, state 10) |
| `CartEmptyState`                   | empty cart: explanation + continue shopping + browse catalog                      |
| `DatePicker` / `Combobox`          | future-ready; headless primitive                                                  |

> The built `Field` atom owns label/control/hint/error composition; do not create a separate
> `FormField`. `SearchField` remains an inline-only composition in `AdminFilterBar`, not a standalone
> molecule (see the component catalog).

### 4.4 Organisms

**Definition:** a section with a stable, replaceable contract. May receive server actions as props; must not import route actions/services directly.

| Organism                                      | Notes                                           |
| --------------------------------------------- | ----------------------------------------------- |
| `Header`                                      | brand, nav, locale, account, cart; reads no DB  |
| `Footer`                                      | nav groups, legal identity, policy links        |
| `PromoBar`                                    | message + CTA + dismiss                         |
| `ProductCard` / `ProductGrid`                 | catalog presentation; serializable product data |
| `CartDrawer`                                  | lines, summary, checkout CTA, empty state       |
| `PdpMediaGallery` / `PdpBuyBox`               | media and purchase controls, separate organisms |
| `BookingSlotPicker`                           | slot grid + selection + timezone                |
| `CheckoutForm` / `CheckoutSummary`            | form regions and totals/consent                 |
| `OrderTimeline`                               | status history                                  |
| `AdminShell` / `AdminSidebar` / `AdminTopbar` | admin chrome                                    |
| `AdminDataTable`                              | toolbar + table + empty + pagination            |
| `LegalEditor` / `ReadinessPanel`              | owner-only compliance UI                        |
| `CookieBanner` / `PreferencesModal`           | consent                                         |
| `ContactForm` / `NewsletterForm`              | marketing surfaces                              |
| `CommandMenu` / `NotificationCenter`          | future-ready                                    |

### 4.5 API conventions (all components)

| Concern         | Convention                                                                                          |
| --------------- | --------------------------------------------------------------------------------------------------- |
| Visual emphasis | `variant` (mutually exclusive)                                                                      |
| Size            | `size` (`sm \| md \| lg`, plus `icon` where applicable)                                             |
| Semantic color  | `tone` (`neutral \| brand \| success \| warning \| danger \| info`)                                 |
| State           | boolean props (`loading`, `disabled`, `invalid`, `selected`, `open`) mapped to ARIA/data attributes |
| Polymorphism    | `asChild` (single child)                                                                            |
| Composition     | explicit subcomponents (`Card.Header`) or compound exports; no `children`-sniffing                  |
| Ref             | React 19 `ref` prop for new atoms; `forwardRef` only when wrapping a third-party component          |
| Class merge     | `cn()` from `@/lib/cn` (clsx + tailwind-merge)                                                      |
| Test hook       | `data-slot`, `data-testid` only when behavior needs it                                              |
| IDs             | generated with `useId` in molecules; never random per render                                        |

**Forbidden API patterns**

- More than three mutually exclusive booleans (`isPrimary`, `isSecondary`, `isDanger`) → `variant`.
- `style` props for themeable values.
- `className` overrides that re-implement a variant.
- Implicit `type="submit"` on buttons.
- Components that read `window`, `document`, or `localStorage` during render.
- `any` props; discriminated unions for stateful components.

### 4.6 Accessibility requirements

| Requirement | Rule                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------- |
| Labels      | Every control has a programmatic label; `Field` owns `htmlFor`/`id`.                                     |
| Errors      | `aria-invalid`, `aria-describedby`, `role="alert"` or `aria-live`; error text is adjacent and localized. |
| Focus       | Visible `focus-visible` ring using `focus-ring`; never `outline: none` alone.                            |
| Keyboard    | All interactive elements reachable and operable; dialogs trap focus and restore it.                      |
| Semantics   | Native element first (`button`, `input`, `table`, `dialog`); ARIA only to fill gaps.                     |
| Icons       | Decorative icons `aria-hidden`; icon-only buttons require `aria-label`.                                  |
| Targets     | ≥24×24 CSS px minimum; 44×44 preferred for touch.                                                        |
| Motion      | Respect `prefers-reduced-motion`; no essential information in animation.                                 |
| Contrast    | AA 4.5:1 text, 3:1 UI/large; enforced by token tests.                                                    |
| Tables      | `scope="col"`, caption/`aria-label`, `aria-sort` on sortable headers.                                    |
| Toasts      | `role="status"` (polite) or `role="alert"` (assertive) with a dismiss control.                           |

### 4.7 Server/client boundaries

- **Default:** server component. Add `"use client"` only for state, effects, event handlers, or browser APIs.
- Atoms that need interactivity (Button with `onClick`) may be client components; they must remain usable from server components (serializable props only).
- Never import `@/app/actions/*`, `@/modules/*`, `@/infrastructure/*`, or `server-only` from a client component.
- Server actions passed as props must be typed; do not pass arbitrary functions.
- A surface may accept `actions` as an object of server actions; an atom may only accept callbacks (`onClick`) when it is client.

### 4.8 i18n and formatting

- Atoms receive strings; they never call `useTranslations`.
- Molecules/organisms may call `useTranslations`/`getTranslations` when they own a label set; pass `locale` explicitly rather than `useParams` where possible.
- Money uses integer minor units and a single formatter (`formatMoney`); never floats or ad-hoc `toFixed`.
- Dates/times use `Intl` with the active locale and timezone; never hardcoded month names.
- No hardcoded English in atoms; domain organisms must use the message catalogs.

### 4.9 Testing requirements

| Layer             | Minimum                                                                       |
| ----------------- | ----------------------------------------------------------------------------- |
| Atom              | render, variants, disabled/loading, ref/className merge, ARIA/data attributes |
| Molecule          | interaction (typing, selection, error), label/error association, keyboard     |
| Organism          | empty/loading/error, action wiring (mocked action), no server imports         |
| Surface           | all regions render, all states, serializable props, slot overrides            |
| Token             | completeness, contrast, generated CSS freshness                               |
| Visual (optional) | theme × mode × density snapshots for top surfaces                             |

### 4.10 Discovery, catalog, and anti-duplication

Rules alone do not prevent a second Button. Every agent and human must be able to answer
**"does this already exist, and if not, where does it belong?"** before writing UI. This section
defines the inventory of record and the mandatory preflight.

#### Three registries, one workflow

| Registry      | File                               | Answers                                              | Mutability                             |
| ------------- | ---------------------------------- | ---------------------------------------------------- | -------------------------------------- |
| **Rules**     | `docs/specs/DESIGN-SYSTEM_SPEC.md` | How do tokens/components/surfaces work?              | versioned, reviewed                    |
| **Inventory** | `docs/specs/COMPONENT-CATALOG.md`  | What already exists, at which layer, for which role? | **generated** from the manifest        |
| **Manifest**  | `src/components/ui/manifest.ts`    | Machine-readable source for the catalog and gates    | edited in the same PR as the component |

Admin feature components added after ISS-213 (for example `CatalogImportWizard`)
are registered in the manifest and catalog like every other component. The
native file input is a dated audit allowlist exception until a generic
file-dropzone atom exists; do not add a second import component.

`COMPONENT-CATALOG.md` is generated; never hand-edit it. It is regenerated by
`npm run catalog:build`; `npm run catalog:check` is Gate 2b in `scripts/verify.sh` and an explicit
Gate 2c step in `.github/workflows/ci.yml`. Its rows and summary counts are derived from the manifest,
so a component that is not in the manifest is not discoverable and fails the gate. This is the
catalog-freshness slice only; the broader governance gates ship in
`scripts/audit/design-system.ts` (ISS-207).

Manifest entry (required fields):

```ts
export interface ComponentManifestEntry {
  name: string; // PascalCase export
  layer: "atom" | "molecule" | "organism" | "surface";
  file: string; // repo-relative path
  purpose: string; // one sentence: the job it does
  whenToUse: string; // role/conditions
  whenNotToUse: string; // the nearest alternative or "compose with X"
  status: "stable" | "beta" | "deprecated";
  ownerSurface: string[]; // e.g. ["catalog", "admin-products"]
  tokens: string[]; // semantic token families consumed by the component
  /** Required when tokens is empty; never inferred from `since`. */
  tokenMode?: "migration-pending" | "utility-only" | "composition-only";
  a11y: string[]; // e.g. ["labelled", "aria-invalid", "focus-visible"]
  since: string; // version/PR
  replacedBy?: string; // for deprecated entries
}
```

`tokens` is non-empty when the component consumes visual token utilities. An empty list must name
its reason in `tokenMode`: `migration-pending` means the implementation still contains palette
classes and is owed migration; `utility-only` means the component has no visual-token decision (for
example, a screen controller or visually-hidden helper); `composition-only` means a transparent
wrapper delegates all styling to its child or selected template. The last case is not palette debt.
A component with tokens must omit `tokenMode`; the unit contract test rejects contradictory metadata.

Planned catalog notes also record `currentState` and a `disposition`. A `build-candidate` identifies
an unbuilt, issue-backed capability; an `inline-note` records an existing inline composition and is
not a request to extract a standalone component.

#### Mandatory preflight (before writing any UI)

1. **Read the chain:** `AGENTS.md` → this spec §2–§5 → `COMPONENT-CATALOG.md` →
   `THEMING_SPEC.md` / `PAGES_SPEC.md` for the surface.
2. **Search by role, not just name.** Search the catalog for the job ("primary action", "text
   field", "empty list", "page header") and for synonyms. A component may already exist under a
   different name.
3. **Reuse before create.** If an existing component covers the role (even ~80%), extend it with a
   `variant`, `size`, `tone`, or a slot — do not add a second component. Extending an atom's API is
   a reviewed change to the manifest, not a new file.
4. **Classify before create.** If nothing covers it, decide the layer with §2.1. A page-local
   component is allowed for a **first** use; on the **second** use it must be promoted into the
   existing domain or surface folder that owns the role and entered in the manifest. Shared atoms
   live in `ui/`; do not create new `patterns/` or `blocks/` directories to mirror layer names.
5. **Register in the same PR.** New component ⇒ manifest entry + test + regenerated catalog. A PR
   that adds `src/components/ui/*.tsx` without a manifest entry fails `ISS-207`.
6. **Do not build `Later` capabilities ad hoc.** If the capability map (§7) marks it `Later`, adding
   it requires an issue that moves it to `Next`/`Now` and updates this spec. Silent expansion is a
   duplicate risk.

#### What counts as a duplicate

| Situation                                                                   | Verdict                                                                     |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| Same role, same layer, different name (`PrimaryButton` vs `Button`)         | **Duplicate** — delete one                                                  |
| Same role, different layer (`Button` atom vs `CheckoutSubmit` organism)     | Allowed if the organism composes the atom; forbidden if it re-implements it |
| Same role, one is page-local and has one consumer                           | Temporary; must be promoted or deleted on second use                        |
| Two components that differ only by spacing/color                            | **Duplicate** — use `variant`/`size`/`tone`                                 |
| Two components that differ by behavior/contract (native select vs combobox) | Allowed; cross-link `whenNotToUse`                                          |

#### Drift and deprecation

- The unit contract checks that every `src/components/**/*.tsx` file appears in the manifest, every
  manifest path exists, metadata is valid, planned and built names are disjoint, and the generated
  catalog matches exactly. `npm run catalog:check` is Gate 2b in `scripts/verify.sh` and an explicit
  Gate 2c step in `.github/workflows/ci.yml`; `scripts/audit/design-system.ts` owns the remaining governance gates (ISS-207).
- Deprecation: set `status: "deprecated"`, add `replacedBy` naming a built manifest entry, keep a
  one-release alias, add a `@deprecated` note and a migration line in the catalog. Remove only after
  the release that introduced the replacement has shipped.
- The catalog is reviewed in the same PR; it is not a separate documentation chore.

---

## 5. Surface standard

### 5.1 Definition and types

A **surface** is a page-level composition with a named, versioned contract. It owns layout and region order; it does **not** fetch, authorize, or mutate directly.

| Family                | Examples                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------- |
| **Storefront screen** | Landing, Catalog, ProductDetail, Checkout, OrderConfirmation, About, Contact, Faq, Terms, Privacy |
| **Portal surface**    | AdminShell/Dashboard/List/Detail/Form/Settings, Account, Auth, OwnerSetup                         |
| **System surface**    | NotFound, Error, Loading, Unauthorized                                                            |

### 5.2 Contract shape

```ts
export type SurfaceState = "ready" | "loading" | "empty" | "error" | "unauthorized";

export interface SurfaceContract<Data, Actions = Record<string, unknown>> {
  locale: string;
  data: Data;
  actions?: Actions;
  /** Replaceable regions; defaults come from the surface implementation. */
  slots?: Partial<Record<string, React.ReactNode>>;
  state?: SurfaceState;
  /** Route-authored content for the selected state; explicit null clears the region. */
  stateContent?: Partial<Record<SurfaceState, React.ReactNode>>;
}
```

**Rules**

1. Props are serializable except explicitly typed server actions.
2. The surface renders a stable region order; a slot may replace a region but not reorder the page.
3. State selection is route-authored. If `stateContent` contains the selected key, render that value (including explicit `null`); otherwise render the default children. Do not invent route states.
4. The surface sets `data-surface="<name>"` and `data-surface-state`; loading state also exposes `aria-busy`. Density is inherited from the root `<html data-density>` contract and is never a per-surface prop.
5. The surface must not import `@/modules/*`, `@/infrastructure/*`, `next/headers`, env, or the DB.
6. A route passes only what the surface needs; no `select *` rows.
7. A surface over 250 lines must extract organisms/regions.
8. A surface must be renderable in isolation with fixture props (contract test).

### 5.3 Region maps

The localized root layout owns shared chrome and overlays (`PromoBar`, `Header`, `Footer`, cookie consent,
statutory identity, and `CartDrawer`). It also wraps account/admin routes, so `StorefrontTemplate` is a
page-content surface and must not duplicate that global shell.

Regions marked _(pack)_ are rendered only by a screen-pack implementation; the built-in default
template renders the route's own markup inside one page-content region. All ten keys have a built-in
default surface. `LandingScreen` and `CatalogScreen` also have bundled pack implementations; the
remaining region lists below are the **contracted target for pack authors**, not missing defaults.

| Surface             | Regions (in order)                                                      |
| ------------------- | ----------------------------------------------------------------------- |
| Storefront template | `main` page-content region; route-owned state/content                   |
| Landing             | `hero`, `trust`, `featured`, `categories`, `story`, `faq`, `newsletter` |
| Catalog             | `header`, `toolbar`, `filters`, `grid`, `pagination`, `empty`           |
| Product detail      | `media`, `buybox`, `details`, `booking`, `related`                      |
| Cart                | `lines`, `summary`, `empty`, `checkout-cta`                             |
| Checkout            | `form`, `summary`, `consent`, `submit`, `error`                         |
| Order               | `status`, `items`, `totals`, `delivery`, `actions`                      |
| Account             | `nav`, `overview`, `sessions`, `orders`, `deliverables`, `security`     |
| Auth                | `card`, `form`, `footer`                                                |
| Admin shell         | `sidebar`, `topbar`, `page-header`, `content`                           |
| Admin list          | `filters`, `table`, `empty`, `pagination`                               |
| Admin detail        | `header`, `summary`, `sections`, `actions`                              |
| Admin form          | `header`, `sections`, `errors`, `actions`                               |
| Legal               | `toc`, `body`, `meta`, `warnings`                                       |
| Error/NotFound      | `code`, `message`, `actions`                                            |

### 5.4 States

| State          | Required content                                           |
| -------------- | ---------------------------------------------------------- |
| `loading`      | Skeleton or spinner, `aria-busy`, no layout shift          |
| `empty`        | Explanation + primary action; never a blank region         |
| `error`        | Human message + retry/support action; no raw stack/DB text |
| `unauthorized` | Login/return action; no data leak                          |
| `ready`        | Normal content                                             |

Route-level errors continue to use `error.tsx`/`not-found.tsx` (both render `ErrorTemplate`); the surface
state is for section-level failures (e.g., a failed list query). `SurfaceStateBoundary` implements the
vocabulary and the explicit-null rule and keeps `data-surface` stable while state content changes.
Catalog loading and empty results are wired through the storefront surface; the remaining routes keep
their existing Next loading/error boundaries. The absence of a screen-level accessibility audit means
`loading`/`error` semantics are reviewed, not proven.

#### 5.4.1 The `empty` state is a taxonomy, not one message

`empty` is the state most often implemented as `"Nothing here."` — which is why it is the state most
often wrong. A region can be empty for reasons that need **different words and different next steps**,
and telling them apart is the contract. Every route that can render `empty` must decide which of these
it is:

| Variant                        | When                                                                     | Required content                                                                   | Must not say                                   |
| ------------------------------ | ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------- |
| **first run**                  | The store has never had this data (no products, no messages, no orders). | What this region is for, and the action that creates the first item.               | "Reset filters", "inbox zero"                  |
| **filtered / no results**      | Data exists; the current query excluded it.                              | The active filter acknowledged, plus a clear/reset action and the unfiltered path. | "You have no orders"                           |
| **inbox zero / all caught up** | The work queue is clear and the history is not empty.                    | An affirmative statement that nothing is waiting.                                  | Anything that reads as a failure               |
| **no tasks**                   | An assigned queue (a collaborator's sessions or orders) is empty.        | Who fills it and how it arrives.                                                   | A create action the viewer cannot perform      |
| **no files**                   | A record has no attached files.                                          | That attachments will appear here once added.                                      | A download action                              |
| **no alerts**                  | A monitoring list has nothing to report.                                 | That an all-clear is a real result, and what would appear here.                    | A blank panel or a zero-row table with no copy |

Rules:

1. **Never collapse two variants into one string.** "No products match the filter" and "this store has
   no products" are both `empty` and are not the same sentence.
2. **Every variant keeps the region's heading.** An `empty` region replaces the _content_, not the
   section title — a heading followed by nothing is the defect this replaces.
3. **`EmptyState` carries at most two actions** (`action` + `secondaryAction`). A third means the
   region is doing two jobs; split it. Both are caller-supplied real controls.
4. **`empty` is not an error and must not be announced as one.** No `role="alert"`; use the atom's
   default (silent) region, or `role="status"` via `Alert` for a _change_ into an empty state.
5. **An empty region is never a dead end**: at minimum it links one level up.

State 5 (**offline**) is a shell state, not a surface state: `OfflineNotice` mounts once in the
localized root layout, so every route inherits it. It must assume online on first paint, must not
reload automatically (that destroys unsaved checkout or edit input), and announces politely with a
real retry control.

State 10 (**drop zone**) is a molecule with a pure rules module (`src/modules/catalog/image-upload.ts`).
The browser's `File.type` is advisory: the component pre-flights type, size, count, duplicates, and
alt-text length so the operator sees a named reason, and the server re-validates the bytes. A drop
zone that accepts a file the API rejects is worse than no drop zone.

`tests/unit/empty-states/` pins each variant's behaviour.

### 5.5 Slot standard

A **slot** is a named replaceable region with a typed props contract and a default implementation.

**Rules**

1. Slot names are a closed union (`StorefrontSlotName`, 14 members today) plus a future `PortalSlotName` that does **not** exist yet; adding a name requires updating this spec, `SlotPropsMap`, the usage test, and — for portal slots — introducing that type deliberately.
2. Every declared slot name must have at least one `<StoreSlot>` usage or an explicit `reserved` annotation; no orphan contracts. `PromoBar` and `CartDrawer` are registered, typed slots in the localized root layout.
3. Default implementations are real components in `src/components/surfaces`, `ui/`, or the domain folder that owns them (`layout/`, `catalog/`, `pdp/`, `cart/`), not inline page markup. `src/components/blocks/` does not exist yet.
4. Slot props are serializable; `on*` callbacks only for explicitly client slots.
5. Slots must not fetch, read env/DB, or call route actions directly.
6. Slot fallback must render a complete region (including its empty/error state), not `null`, unless the region is intentionally omitted.
7. A slot override must not change the surrounding surface’s contract or legal/checkout invariants.

### 5.6 Admin surface (new)

Admin gets the same rigor as the storefront:

| Surface           | Contract                                                                          |
| ----------------- | --------------------------------------------------------------------------------- |
| `AdminShell`      | `sidebar`, `topbar`, `page-header`, `content`; role-aware nav via props, never DB |
| `AdminDashboard`  | stat cards, recent orders, low stock, jobs health; `loading`/`empty`/`error`      |
| `AdminList`       | `filters`, `table`, `empty`, `pagination`; server-side pagination/search          |
| `AdminDetail`     | `header`, `summary`, `sections`, `actions`                                        |
| `AdminForm`       | `header`, `sections`, `errors`, `actions`; unsaved-changes guard                  |
| `AdminSettings`   | sectioned forms (legal, compliance, shipping, tax)                                |
| `AdminDataTable`  | column defs, sorting, selection, bulk actions, empty, pagination                  |
| `AdminPageHeader` | title, description, breadcrumbs, primary/secondary actions                        |
| `AdminFilterBar`  | search, filters, active-filter chips, reset                                       |
| `AdminEmptyState` | message + create/import action                                                    |

The admin shell is density-aware through the root `<html data-density>` contract. `DensitySwitch`
lives in the shell's utilities slot; it toggles the root attribute and persists the shared cookie,
while geometry tokens—not per-surface props—change compact sizing. The browser contract in
`tests/e2e/admin.spec.ts` verifies the actual toggle and reload persistence. The shell must not
render revenue to collaborators; that rule stays in the authz layer and operational DTOs, not in
the component.

### 5.7 Route responsibilities (unchanged)

A route (`page.tsx`) remains responsible for:

- session/authz and capability checks;
- data fetching, pagination, filtering;
- calling server actions;
- redirects, `notFound()`, `generateMetadata`;
- passing serializable props + typed actions to the surface.

A refactor must not move these into a surface or component.

---

## 6. Theme pack standard

### 6.1 Pack schema (v1)

The **shipped** validator (`src/themes/pack-loader.ts`) accepts exactly this:

```ts
export interface ThemePack {
  // implemented
  name: string; // required, non-empty
  version: string; // required, non-empty
  description?: string;
  author?: string;
  preset?: ThemePreset; // full §2 token contract; validated by validateThemePreset
  slots?: Partial<{ [K in StorefrontSlotName]: ComponentType<SlotPropsMap[K]> }>;
}
```

Screens travel in a separate `CommerceScreensPack` (`src/themes/screen-registry.tsx`:
`name`, `version`, `description?`, `author?`, `screens`), not inside `ThemePack`.

**Aspirational v1 schema — not implemented; do not put these fields in a pack.** Earlier revisions of
this spec described `schemaVersion`, `id`, `compatibility`, top-level `tokens.light/.dark`,
`typography`/`shape`/`elevation`/`motion`/`layout`, `screens`, and `fonts`. None of them is read by the
code: the id lives on `preset.id`, the token families live on `ThemePreset`, and `fonts` has no loader.
A pack that carries them passes the current validator because unknown keys are ignored — which is a
validator gap (ISS-207 closed without it; follow-up needed), not support. Unknown-key rejection, `compatibility` ranges, font loading, and
portal slot keys are future work; adding them is a spec change plus a validator change in one PR.

- A pack with neither `preset` nor any `slots` validates with a warning; a token-only pack is valid.
- Slot keys must be members of `StorefrontSlotName`; an unknown key is an error.
- A pack that ships slot components should also ship its `preset`, or it inherits someone else's tokens.
- Bundled today: `atelier-sample` (preset + `HeroSection`, `ProductCard`) and `bune-retail`
  (preset + `HeroSection`). Bune is selected alone by default. For alternate deployments, change
  `THEME_PACKS` at server start. Do not combine Bune with another pack.

### 6.2 What a theme can and cannot change

| Can change                                                                                 | Cannot change                                           |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Colors, typography, radii, elevation, motion, spacing rhythm, containers, density defaults | Information architecture, region order, page routes     |
| Component variants via token values (e.g., control radius/height)                          | Business rules, authz, pricing, inventory, booking      |
| Slot/screen implementations through the registry                                           | Legal content, consent requirements, statutory identity |
| Font stacks in `preset.typography`, using licensed fonts loaded by the app                 | Arbitrary remote CSS/JS, inline scripts, CSP bypasses   |
| Copy only through the app’s i18n/config layer                                              | Hardcoded policy text in a component                    |

### 6.3 Validation and activation

1. `npm run theme:import -- <path>` loads the module and validates `name`, `version`, the full
   `preset` (all required colors, both modes, the 33 contrast pairs) and that every `slots` key is a
   real `StorefrontSlotName` whose value is a function or object. That value check is shallow:
   `null` is an object, so `{ HeroSection: null }` passes import and then renders the fallback instead
   of the override; a prop mismatch is caught only by `tsc` against an annotated `ThemePack`. The
   importer does **not** write files, register the pack, check screens, or validate a
   `compatibility` range.
2. Bundling is an explicit code change: add the pack to `BUNDLED_THEME_PACKS` in
   `src/themes/activate.ts`, its preset to `BUNDLED_THEME_PRESETS` (`preset-catalog.ts`), and its id to
   `BUNDLED_THEME_OPTIONS` (`types.ts`).
3. `npm run theme:css` regenerates the CSS; `theme:check` fails if stale or over the gzip budget.
4. Server activation reads `activeThemeConfig.themePacks` / `THEME_PACKS` — a **bundled name**, not a
   disk path. An unknown name in `THEME_PACKS` warns and falls back to the configured list.
5. Precedence: pack tokens > preset tokens > default preset. Slot/screen overrides are last-registered-wins, validated.
6. Unknown/invalid **cookie** value → validated default + a server warning; never a blank page.
   Unknown **configured** `activeTheme` is different: `getActiveThemePreset()` resolves through
   `getThemePreset()`, which silently returns `minimal-mono`, so the layout sees a valid id and logs
   nothing. Selecting an unregistered preset is a silent fallback today (not implemented; ISS-207 closed without it, follow-up needed).

### 6.4 Legal and checkout invariants (non-negotiable)

A theme pack or screen override must preserve:

- `LegalConsent` (or equivalent unchecked terms/privacy controls) with links outside the label, associated via `aria-describedby`; reading a policy must not toggle consent.
- `acceptTerms`/`acceptPrivacy` submission and server validation; no client-only acceptance.
- Server-resolved legal versions/timestamps; no hardcoded ids.
- Draft/review/integrity warnings outside the replaceable screen.
- MX statutory identity outside the footer override.
- `checkoutAction` / `/api/v1/checkout` as the only order path; no direct persistence.
- Collaborator revenue opacity (the theme must not surface `totalInCents`/`subtotalInCents` to collaborators).

---

## 7. Future component capability map

This map anticipates components the repository does not need yet but will likely need. It prevents ad-hoc implementations and tells agents what to build vs. wrap.

**Legend:** `Now` = Sprint 0/1, `Next` = Sprint 2/3, `Later` = post-release, `Wrap` = adopt a headless primitive and style it, `Native` = use the platform element, `Inline only` = existing composition and not a standalone build request.

| Capability                                                                         | Layer         | Horizon        | Approach                                                                                                         |
| ---------------------------------------------------------------------------------- | ------------- | -------------- | ---------------------------------------------------------------------------------------------------------------- |
| Button / IconButton / ButtonGroup                                                  | Atom          | Now            | Own + CVA                                                                                                        |
| Input / Textarea / Select / Checkbox / Radio / Switch                              | Atom          | Now            | Own; native first                                                                                                |
| Field / Label / FieldError / HelpText                                              | Atom          | Now            | Own; `useId`                                                                                                     |
| Card / Badge / StatusBadge / Alert / Spinner / Skeleton                            | Atom          | Now            | Own                                                                                                              |
| Money / Price / Kbd / Avatar / Progress / Separator / AspectRatio / VisuallyHidden | Atom          | Now/Next       | Own                                                                                                              |
| Table primitives                                                                   | Atom          | Now            | Own; semantic table                                                                                              |
| EmptyState / ErrorState / PageHeader / Breadcrumbs                                 | Molecule      | Now            | Own                                                                                                              |
| PriceBlock / QuantityStepper                                                       | Molecule      | Next (ISS-204) | Own; currently inline in `PdpBuyBox`                                                                             |
| SearchField (inline-only note)                                                     | Molecule      | Inline only    | Keep the existing AdminFilterBar composition; do not build standalone without a distinct multi-consumer contract |
| Tabs / Accordion / Tooltip / Popover / DropdownMenu / Dialog / Sheet / AlertDialog | Atom/Molecule | Next           | `Wrap` Radix/Headless UI                                                                                         |
| Command palette (`⌘K`)                                                             | Organism      | Later          | `Wrap` cmdk/Radix                                                                                                |
| Combobox / Autocomplete                                                            | Molecule      | Later          | `Wrap` Radix                                                                                                     |
| DatePicker / Calendar                                                              | Molecule      | Later          | `Wrap` react-day-picker                                                                                          |
| FileUpload / Dropzone                                                              | Molecule      | Later          | Own + native input                                                                                               |
| Carousel / Gallery                                                                 | Organism      | Later          | `Wrap` embla                                                                                                     |
| Charts / Sparkline / KPI card                                                      | Molecule      | Later          | `Wrap` Recharts/visx; chart tokens                                                                               |
| Rich text / Markdown renderer                                                      | Organism      | Later          | Own sanitizer + prose tokens                                                                                     |
| Toast / Notification center                                                        | Organism      | Next           | Own provider + `role=status`                                                                                     |
| DataTable (sort/filter/paginate/select)                                            | Organism      | Next           | Own; TanStack Table if needed                                                                                    |
| Sidebar / NavigationMenu / Menubar                                                 | Organism      | Next           | Own + Radix                                                                                                      |
| Resizable / ScrollArea                                                             | Atom          | Later          | `Wrap` Radix                                                                                                     |
| Slider / Rating / ToggleGroup                                                      | Atom          | Later          | Own/Radix                                                                                                        |
| Stepper / Timeline                                                                 | Molecule      | Later          | Own                                                                                                              |
| OTP input                                                                          | Atom          | Later          | Own                                                                                                              |
| Code block / Copy button                                                           | Molecule      | Later          | Own + `Kbd`                                                                                                      |
| Chat / AI message / prompt input                                                   | Organism      | Later          | Only if AI deliverables get a UI                                                                                 |
| ThemeSwitcher / LocaleSwitcher / DensitySwitcher                                   | Molecule      | Next           | Own                                                                                                              |
| Cookie banner / preferences                                                        | Organism      | Now (exists)   | Migrate to atoms                                                                                                 |
| Legal editor / readiness panel                                                     | Organism      | Now (exists)   | Migrate to atoms                                                                                                 |
| Command/notification/permission empty states                                       | Molecule      | Next           | Own                                                                                                              |

**Rule:** do not adopt a library’s visual layer. Adopt a headless primitive, wrap it in `src/components/ui`, map its states to our tokens, and expose our API. A dependency that ships its own CSS is not allowed.

---

## 8. Governance and verification

### 8.1 Static gates (`scripts/audit/design-system.ts`)

**Status 2026-12-09:** `scripts/audit/design-system.ts` is live as Gate 2c in `scripts/verify.sh`,
together with `theme:check`; catalog freshness is Gate 2b/2c in CI. It audits palette classes, raw
interactive elements, `dark:`, themeable inline styles, and the 250/400-line surface budget. Existing
migration debt is explicit, dated, and count-bounded in `scripts/audit/design-system-allowlist.json`
(expires 2027-03-31); new violations fail `--error`. Token completeness/contrast, manifest/catalog,
and slot usage remain enforced by their unit tests and the catalog gate.

Target: run in `scripts/verify.sh` (static phase, no Docker):

| Gate                | Rule                                                                                                                                                        | Initial mode |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| Palette classes     | No `(bg                                                                                                                                                     | text         | border | ring     | …)-{palette}-{shade}`in`src/components/**`, `src/app/**` | warn → error                                        |
| Raw elements        | No `<button                                                                                                                                                 | input        | select | textarea | table                                                    | dialog>`in`src/app/**` (allowlist during migration) | warn → error |
| Dark variants       | No `dark:` utilities                                                                                                                                        | error        |
| Inline theme styles | No `style={{ color                                                                                                                                          | background   | border | padding  | … }}`; allow documented geometry                         | warn → error                                        |
| Token completeness  | Every preset/pack has all required tokens in both modes                                                                                                     | error        |
| Contrast            | Required pairs meet AA                                                                                                                                      | error        |
| Generated CSS       | `themes.css` matches presets (`--check`)                                                                                                                    | error        |
| Manifest            | Every `src/components/**/*.tsx` file has an entry with purpose/whenToUse/whenNotToUse/ownerSurface; every path exists; deprecated entries name `replacedBy` | error        |
| Catalog drift       | `COMPONENT-CATALOG.md` matches the manifest (`catalog:build --check`)                                                                                       | error        |
| Slot usage          | Every declared slot has a usage or `reserved` annotation                                                                                                    | error        |
| Surface budget      | Warn >250 lines; error >400 without an allowlist                                                                                                            | warn         |

### 8.2 Unit/integration tests

Exists today (names are runnable as written):

- `tests/unit/design-tokens.test.ts` — token completeness for every preset/density, the 33 contrast
  pairs per preset per mode, alias resolution, `-rgb` generation, unknown-token rejection.
- `tests/unit/components/*.test.tsx` — atom/molecule contracts, import boundary, manifest coverage of
  every `src/components/ui/*.tsx` file, planned-vs-shipped consistency.
- `tests/unit/commerce-screen-defaults.test.tsx` — every `CommerceScreen` key renders its default
  surface without moving route content; state forwarding; registered pack wins and receives route
  content as children.
- `tests/integration/surfaces/storefront-contract.test.tsx` — all 10 screen contracts, all surface
  states, PromoBar/CartDrawer overrides, legal/checkout source invariants, and the 250-line page budget.
- `tests/unit/pdp-split.test.tsx` — PDP controller delegation plus gallery, buy-box, details, and
  booking regression coverage.
- `tests/unit/storefront-slot-usage.test.ts` — every `StorefrontSlotName` has a `<StoreSlot>` usage or
  an `@slot-reserved` annotation in comment-stripped source.
- `tests/unit/surfaces/palette-gate.test.ts` — zero palette classes / hex / `dark:` in the
  admin+account+auth files that stream owns, plus the admin page size budget.
- `tests/e2e/theme-token-contract.spec.ts` — cookie-driven attributes, computed token values, no
  injected `<style>` (needs a browser).
- `tests/e2e/storefront-lite-visual.spec.ts` — rendered inverse story and footer controls in both
  modes. Check normal, hover, pressed with and without hover, and keyboard focus: at least 4.5:1
  for the text and 3:1 for the focus ring against the offset and surrounding surface. The token
  table alone cannot detect a mismatched state override. See [Lite samples](../planning/BUNE-RETAIL-VISUAL-SPEC.md#113-lite-implementation-and-comparison).
- `tests/e2e/storefront-lite.spec.ts` — includes focus return after cookie preferences Save removes
  the banner and keyboard access to the separate newsletter privacy link.
- `npm run catalog:check` — Gate 2b in `scripts/verify.sh` and a CI step.
- `npm run audit:design-system -- --error` — Gate 2c static audit; existing debt is count-bounded in
  `scripts/audit/design-system-allowlist.json`.
- `npm run theme:check` — Gate 2c generated-CSS freshness.
- `tests/unit/component-catalog.test.ts` — manifest/source coverage, metadata, token-mode honesty,
  planned/built disjointness, generated-catalog freshness, and guidance/template links.

Theme e2e coverage that exists:

- `tests/e2e/theme-token-contract.spec.ts`, `theme-override.spec.ts`, `theme-fallback.spec.ts` — token contract, pack override and fallback paths.

Planned, **not present** (do not cite it as passing):

- A full surface × 3 themes × 2 modes × 2 densities matrix spec.

### 8.3 Review checklist (PR)

- [ ] New visual value is a token (or justified as a one-off).
- [ ] Closest `COMPONENT-CATALOG.md` entry named; reused/extended, or new with a reason.
- [ ] No palette class, hex, `dark:`, or themeable inline style.
- [ ] Component has a layer, a manifest entry, and a test; catalog regenerated.
- [ ] Surface has a contract, region map, and all states.
- [ ] Slot name is in the union and has a usage test.
- [ ] Theme pack passes completeness/contrast.
- [ ] Legal/checkout invariants untouched.
- [ ] `THEMING_SPEC.md`/`PAGES_SPEC.md`/prompts updated when the contract changes.
- [ ] `DESIGN-SYSTEM_AUDIT.md` addendum when a `DS-*` finding is addressed.

### 8.4 Definition of Done for this standard

1. ADR-034 accepted.
2. This spec merged; `THEMING_SPEC.md` updated to reference it.
3. `DESIGN-SYSTEM-AUDIT.md` merged; `ISS-200`…`ISS-210` created.
4. Prompts replaced; `COMPONENT_BUILD_PROMPT.md` and `DESIGN_SYSTEM_AUDIT_PROMPT.md` added.
5. Gates wired warn-first, then error after the migration.
6. README/theming docs match the code.
7. Continuity layer merged: `COMPONENT-CATALOG.md` generated from `manifest.ts`, `DESIGN-SYSTEM-CONTRIBUTING.md` published, and `AGENTS.md`/`WORKFLOW.md`/issue/PR templates point at them.
8. Onboarding proof: the dry-run UI task in §8.5 finds the right existing component and layer without reading the whole repository.

### 8.5 Agent onboarding and contract maintenance

A new agent (or human) must be able to join a UI task without rediscovering the system. The
onboarding chain is mandatory and short:

| Order | Read                                        | Why                                                                                             |
| ----- | ------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| 1     | `AGENTS.md`                                 | operating rules; its UI row must point here                                                     |
| 2     | `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` | the "start here" walkthrough: architecture in one page, catalog, recipes, no-duplicate protocol |
| 3     | `DESIGN-SYSTEM-SPEC.md` §2–§5               | the rules                                                                                       |
| 4     | `COMPONENT-CATALOG.md`                      | what already exists                                                                             |
| 5     | `THEMING_SPEC.md` / `PAGES_SPEC.md`         | the surface being changed                                                                       |
| 6     | the nearest component + its test            | the local pattern to follow                                                                     |

**First-task checklist (paste into the issue/PR):**

- [ ] I read the six items above.
- [ ] I searched the catalog by role and synonym; the closest existing component is: ______.
- [ ] I am reusing / extending / creating (circle one); if creating, why no existing component fits.
- [ ] My component's layer is: atom / molecule / organism / surface.
- [ ] Manifest entry added/updated; `catalog:build` regenerated.
- [ ] Tokens only; no palette class, hex, `dark:`, or themeable inline style.
- [ ] States: default / hover / focus / active / disabled / loading / error as applicable.
- [ ] A11y: label, error association, keyboard, focus ring, contrast.
- [ ] Test added; `verify` green; docs updated per ADR-030.

**What CI can and cannot catch.** Gates catch palette classes, raw elements, missing manifest
entries, stale catalog/CSS, missing contrast pairs, orphan slots, and size budgets. Gates **cannot**
detect semantic duplication (a `PrimaryButton` that re-implements `Button`). That requires the
preflight + review checklist. Reviewers reject a UI PR that does not name the closest existing
component.

**Maintenance cadence**

| Event                                  | Action                                                                                                         | Owner               |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------- | ------------------- |
| Any component added/changed/deprecated | update manifest + regenerate catalog in the same PR                                                            | PR author           |
| Any token family added/renamed         | update spec §3.3 + generated CSS + migration note                                                              | PR author           |
| Any surface/slot added                 | update spec §5.3/§5.5 + usage test                                                                             | PR author           |
| Release                                | re-run design-system audit (§1.7); add a dated addendum                                                        | release owner       |
| Quarterly                              | review `Later` capabilities; promote/demote with an issue; prune deprecated entries past their removal release | design-system owner |

**Living contract rule:** if code and catalog disagree, the catalog is regenerated from the
manifest and the manifest is corrected — never the other way around. If the spec and code disagree,
the spec wins and the code is the finding.

---

## 9. Migration strategy (expand → migrate → contract)

1. **Expand:** add the new tokens and generated CSS alongside the existing names. Alias old CSS variables to new ones (`--bg-primary: var(--surface-page)`) so both work during migration.
2. **Freeze:** palette/raw-element lint starts as `warn`; new code must follow the standard.
3. **Migrate atoms:** auth/admin forms first (they contain invalid utilities), then admin shell/lists, then storefront.
4. **Migrate surfaces:** extract page-local fallbacks into `src/components/surfaces`; add contract tests.
5. **Contract:** remove legacy CSS aliases and flip lint to `error`; keep the legacy `ThemePreset.layout` field absent and `layoutTokens` visual-only (ISS-200 removed page composition from presets—composition belongs to screen/slot overrides).
6. **Verify:** `npm run verify`, theme matrix e2e, audit addendum with evidence.

**Rollback:** each step is a separate commit/PR; old classes and aliases remain until the step is verified. No big-bang rewrite, no mixed state that renders worse than today.

---

## 10. Open decisions and future work

| Decision                   | Recommendation                                                                       | Trigger                     |
| -------------------------- | ------------------------------------------------------------------------------------ | --------------------------- |
| Tailwind 4 (`@theme`)      | After the Next 16 upgrade (ISS-160); keep the v3 mapping until then                  | Next 16 merged              |
| Headless primitives        | Adopt Radix for Dialog/Popover/Select/Tabs/Tooltip/Menu; local `Slot` until then     | First overlay component     |
| Storybook vs `/dev/design` | Prefer a gated `/dev/design` route in this stack; revisit if the component count >40 | Sprint 2                    |
| Visual regression          | Playwright screenshots for top 8 surfaces after the token contract stabilizes        | Sprint 3                    |
| Charts                     | Recharts or visx + chart tokens; no library CSS                                      | First dashboard chart       |
| Per-tenant branding        | Not in the current model; needs a data model + CSS delivery design                   | Multi-store requirement     |
| Font loading               | Use local `@font-face` as in Bune; the pack has no font loader or remote CSS         | Theme pack with custom font |
| DTCG export                | Add a `tokens.json` export when a design tool pipeline exists                        | Figma/design-tool request   |

The **component catalog** (`COMPONENT-CATALOG.md`), **contributor guide**
(`docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`), and **manifest** are not open decisions — they are
required by §4.10 and §8.5 and ship with this standard (`ISS-210`). They exist so a future agent can
discover what is already built before adding anything.

---

## 11. References

- Audit and evidence: `docs/planning/DESIGN-SYSTEM-AUDIT.md`
- ADR: `docs/adr/ADR-034-component-surface-token-architecture.md`
- Existing theming spec: `docs/specs/THEMING_SPEC.md`
- Page/slot spec: `docs/specs/PAGES_SPEC.md`
- Admin spec: `docs/specs/ADMIN_SPEC.md`
- Tailwind theme variables (v4 reference; v3 mapping above): <https://tailwindcss.com/docs/theme>
- shadcn/ui token convention (background/foreground pairs, radius scale, `@theme inline`): <https://ui.shadcn.com/docs/theming>
- IBM Carbon token tiers (core vs component): <https://carbondesignsystem.com/elements/color/tokens/>
- W3C Design Tokens Community Group format (types, aliases, groups, `$description`, `$deprecated`): <https://tr.designtokens.org/format/>
- Atomic Design methodology: <https://atomicdesign.bradfrost.com/chapter-2/>

## Admin list ownership clarification (ISS-203)

Routes own authorization, filters, query windows, Suspense/error placement and
pagination controls. `AdminDataTable` receives ready rows and a route-owned footer;
it does not fetch or infer paging. `AdminStateRegion` presents supplied states,
not access policy. Retry must request fresh server data, not merely reset the same
failed payload. Preserve all frozen surface props and accessible state semantics.
Existence checks precede streaming detail fallbacks so missing records stay 404.

The Users list supplies only the authorized `canManageOwners` presentation flag
to its data subtree; its route capability denial precedes Suspense and HTTP headers.

The same pre-stream capability rule applies to products, orders, customers,
inventory, jobs, newsletter, deliverables, sessions, contact and LLM costs. Their
route guard resolves before the page-local loading boundary; segment loading
must not wrap denial. Preserve existing redirect destinations (inventory: login;
other capability denials: admin), data queries, scoped pagination and frozen props.
