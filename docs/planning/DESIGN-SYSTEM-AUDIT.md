# Design System Audit — Tokens, Components & Surfaces

- **Revision:** `79aa8eb` (`main`, 2026-12-06); landed after `d677a6a` (intervening commits are ISS-180/181 and sandbox tooling; no design-system files changed)
- **Scope:** `src/components/**`, `src/app/[locale]/**`, `src/themes/**`, `src/config/store.config.ts`, `tailwind.config.ts`, `src/app/globals.css`, `docs/specs/THEMING_SPEC.md`, `docs/specs/PAGES_SPEC.md`, `docs/specs/ADMIN_SPEC.md`, `docs/prompts/*`
- **Method:** static analysis + local fixture only. No production access, no visual pixel review, no vendor dashboard, no dependency licence review.
- **Process:** `docs/planning/AUDIT-PROCEDURE.md` §1.7 (added by the same PR that lands this audit).
- **Status:** Baseline audit complete; remediation had not started at this revision.
  ISS-203 admin/account/auth remediation is now integrated; see §19 for current
  local evidence. The counts and verdict below are the historical snapshot, not
  a current measurement.
- **Bounded scope:** this audit measures only the **design-system contract** — how visual decisions are named, owned, consumed, and replaced. Behavioural, security, and data findings remain owned by `DASHBOARD-AUDIT.md`, `ACCOUNT-AUDIT.md`, `STOREFRONT-AUDIT.md`, and `GLOBAL-AUDIT.md`; §7 lists cross-references instead of re-filing them.

---

## 0. Executive summary

**Verdict:** the three-layer theming engine is structurally sound and the registry/pack mechanism is genuinely good. The **contract between the layers is not implemented**: the repository ships four incompatible token vocabularies, 1,240 palette-class occurrences across 68 TSX files, zero `var(--…)` consumption in TSX, no shared atom layer, and six surfaces with no contract at all. The advertised “pure token/config theming, zero component changes” is currently false: changing a preset changes nothing the merchant can see, and some shipped controls already use classes that generate no CSS.

| Severity         | Count | Meaning in this audit                                                                                                                            |
| ---------------- | ----: | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| **C** (critical) |     0 | No data loss, wrong money, or access failure **caused by the design system**. (Broken inventory/product flows are owned by the dashboard audit.) |
| **H** (high)     |     3 | Headline product promise broken, or shipped UI is visibly/accessibly broken.                                                                     |
| **M** (medium)   |     5 | Correctness/operability gap that compounds with every new page.                                                                                  |
| **L** (low)      |     3 | Drift, documentation, or config-boundary debt.                                                                                                   |

**The one paragraph:** fix the token vocabulary first (one contract, generated CSS, `-rgb` companions, real `data-theme`/`data-mode`), then ship the atom layer and migrate auth/admin forms (they already contain invalid utilities), then give admin and the remaining storefront flows real surface contracts, then expand the token families and turn the rules into gates. Attempting the component migration before the token contract exists would multiply the rework by the number of new components.

---

## 1. Definitions used by this audit

These definitions are normative for the audit and for `docs/specs/DESIGN-SYSTEM_SPEC.md`.

| Term                | Definition                                                                                                                                                                                   | Decision test                                                                          |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| **Token**           | A named visual decision (color, type, space, shape, elevation, motion, layout, component geometry) that a component consumes without knowing the underlying value.                           | Does changing it change appearance without changing markup or logic?                   |
| **Primitive token** | A raw scale value (`neutral.900`, `space.4`, `radius.2`). Never consumed by a component.                                                                                                     | Is it a value, not a role?                                                             |
| **Semantic token**  | A role in the UI (`surface.card`, `fg.muted`, `border.subtle`). Consumed by components.                                                                                                      | Does the name describe intent rather than appearance?                                  |
| **Component token** | A knob owned by one component (`button.primary.bg`, `table.row.height`). Must alias a semantic token.                                                                                        | Would another component misuse it?                                                     |
| **Component**       | A reusable UI unit with a typed prop contract, no route/data ownership. Subdivided into **atom**, **molecule**, **organism**.                                                                | Is it rendered in more than one composition, or does it encode a reusable interaction? |
| **Atom**            | One element or a trivial composite: Button, Input, Badge, Card surface, Field.                                                                                                               | Can it render without any domain type?                                                 |
| **Molecule**        | 2–7 atoms forming one interaction: EmptyState, ErrorState, PageHeader, PriceBlock, QuantityStepper, PaginationBar.                                                                           | Does it have one job and a small prop surface?                                         |
| **Organism**        | A section with a stable, domain-agnostic contract: Header, Footer, ProductCard, CartDrawer, CheckoutSummary, AdminShell, DataTable.                                                          | Could a theme replace it without touching the page?                                    |
| **Surface**         | A page-level composition with a named, versioned contract and replaceable regions. Two families: **Storefront screens** and **Portal surfaces** (admin, account, auth, setup, legal, error). | Does it own layout and region order, but not data/auth/business rules?                 |
| **Region / slot**   | A named, replaceable area inside a surface (Header, Hero, CheckoutSummary).                                                                                                                  | Can it be replaced independently while the surface keeps its contract?                 |
| **Route (page)**    | The Next.js `page.tsx`: auth, data fetch, action wiring, redirects, `generateMetadata`.                                                                                                      | Does it touch DB, env, session, or redirect?                                           |
| **Theme pack**      | A distributable bundle of semantic tokens + optional slot/screen overrides.                                                                                                                  | Can it ship without changing `src/components`?                                         |

**Layer order (must not be inverted):**

```text
Route (page.tsx)            data · auth · actions · redirects · metadata
  └─ Surface (screen/template)   layout · region order · contract · states
       └─ Region (slot)          replaceable area with typed props
            └─ Organism          section-level UI, domain-agnostic props
                 └─ Molecule     one interaction/unit
                      └─ Atom    one element
                           └─ Token   visual decision
```

A lower layer may not import from a higher layer. An atom may not import `@/modules/*`, `@/app/*`, `next/navigation`, `next/headers`, env, or the DB.

---

## 2. Findings

Finding IDs are stable (`DS-*`). The GitHub issue is only the tracker handle; quote the `DS-*` ID in commits and PRs.

### DS-H01 — The token contract is split into four incompatible vocabularies (High)

**Evidence**

| Layer                         | What it defines                                                                                                                                                  | Where                                                                                                            |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| ADR-016 / Tailwind            | `--background`, `--foreground`, `--primary`, `--primary-foreground`, `--muted`, `--muted-foreground`, `--border` as `hsl(var(--…))`                              | `tailwind.config.ts:10-18`, `docs/adr/ADR-016-design-tokens-theme.md:4`                                          |
| Global CSS                    | `--bg-primary`, `--bg-surface`, `--text-primary`, `--text-muted`, `--border-color`, `--focus-ring` (hex)                                                         | `src/app/globals.css:5-12`                                                                                       |
| Theme presets                 | `--surface-page/card/elevated/muted`, `--fg-default/muted/subtle/inverse`, `--brand-*`, `--border-subtle/default/strong`, `--status-*`, `--radius-*`, `--font-*` | `src/themes/presets.ts:245-283`                                                                                  |
| Theme packs / live components | `bg-surface`, `text-surface-foreground`, `bg-primary`, `text-primary-foreground`, `text-muted`, `border-border`                                                  | `src/components/pdp/booking-slot-picker.tsx:84-126`, `src/components/booking/customer-session-actions.tsx:43,53` |

None of the four sets is a superset of another. `--primary` is **never defined** anywhere, so `bg-primary` compiles to `hsl(var(--primary) / 1)` and is invalid at computed-value time. `bg-primary-600` is not generated at all because `tailwind.config.ts` defines a single `primary` key, not a `primary-600` scale — yet it is used 22 times in auth/admin forms (`login/page.tsx:32,46,61,67,75`, `register/page.tsx:32,47,53,61`, `admin/products/new/page.tsx:42-144`, `admin/products/[id]/edit/product-details-form.tsx:189,416`). `bg-surface` is not in the Tailwind config at all.

**Consequence:** presets cannot drive the default UI; several shipped controls have no button background, no input border, and no visible focus ring. This is not cosmetic debt — the auth and product-create screens are the first screens an operator or merchant touches.

**Fix (M):** one vocabulary (see `DESIGN-SYSTEM-SPEC.md` §3), `-rgb` companion variables for Tailwind alpha support, generated CSS, and a migration alias table so old names keep working for one release.

---

### DS-H02 — Theme presets are not adopted by the UI (High)

**Evidence**

- **1,240** hardcoded Tailwind palette utilities across **68** TSX files; **1,452** `className=` occurrences.
- Top classes: `text-zinc-900` ×141, `border-zinc-200` ×89, `text-slate-500` ×69, `text-zinc-600` ×66, `text-zinc-500` ×65, `border-zinc-300` ×56, `bg-zinc-900` ×54, `text-zinc-700` ×51, `bg-zinc-100` ×46.
- Worst files: `admin/page.tsx` 60, `account/page.tsx` 58, `pdp/product-detail-client.tsx` 56, `admin/orders/[orderNumber]/page.tsx` 56, `admin/customers/[id]/page.tsx` 44, `cart/CartDrawer.tsx` 42.
- The document shell itself is hardcoded: `<html className="h-full bg-white text-zinc-900">` (`src/app/[locale]/layout.tsx:56`).
- **Zero** `var(--…)` references in TSX.
- The theme-aware slot fallback still hardcodes its surface: `rounded-xl border border-zinc-200 bg-white` (`src/components/catalog/product-card-slot.tsx:24`).

**Consequence:** switching `activeThemeConfig.activeTheme` from `minimal-mono` to `warm-editorial` changes no visible pixel in the default storefront or admin. A merchant who buys the “themeable starter” must edit components, which is exactly what the product claims they will not have to do. The 3 presets are effectively sample data for a feature that is not connected.

**Fix (L):** migrate atoms first, then surfaces, with a freeze on new palette classes (see §5 roadmap).

---

### DS-H03 — Dark mode and runtime theme switching are inert (High)

**Evidence**

- Presets emit `.dark { … }` (`src/themes/presets.ts:283`), but:
  - `tailwind.config.ts` has no `darkMode` configuration;
  - `src/app/[locale]/layout.tsx:56` never adds a `dark` class or `data-theme`/`data-mode` attribute;
  - no `dark:` utility is used anywhere (0 occurrences);
  - no `classList`/`data-theme` write exists outside `ThemeProvider`.
- `ThemeProvider` only injects a `<style>` tag with `dangerouslySetInnerHTML` (`src/themes/theme-provider.tsx:63`).
- `setThemeId` and `useStoreTheme` have **no consumer** outside the provider (`grep` over `src`).
- `allowRuntimeThemePreview: true` (`src/config/store.config.ts:127`) is never read.
- There is no theme switcher, no persistence for mode, and no `color-scheme` declaration.

**Consequence:** dark tokens are dead code; users cannot switch theme or mode; a naïve future switcher will cause a hydration flash because the server-rendered `<style>` and the client state are not coordinated. The CSP work in ISS-161 will also collide with the current inline `<style>`.

**Fix (M):** replace the inline style with build-time generated CSS, set `data-theme`/`data-mode` on `<html>` from a cookie, add a `ThemeSwitcher` molecule gated by `allowRuntimeThemePreview`, and test light/dark/system.

---

### DS-M01 — There is no component layer (Medium)

**Evidence**

- **30** TSX files under `src/components` (2,681 lines), grouped by domain (`account`, `booking`, `cart`, `catalog`, `compliance`, `consent`, `layout`, `pdp`, `sections`), not by atomic level.
- No `src/components/ui` (atoms) or `src/components/patterns` (molecules).
- Raw elements across `src`: **85** `<button>`, **125** `<input>`, **24** `<select>`, **16** `<table>`, **7** `<textarea>`.
- The same input class string (`mt-1 block w-full rounded-lg border border-neutral-300 …`) is copied **14** times.
- **14** page-local component definitions (e.g., `admin/page.tsx` defines 6; `product-details-form.tsx` and `prompts-panel.tsx` define 2 each).
- `product-detail-client.tsx` is 458 lines and mixes media, stock, options, quantity, add-to-cart, and booking.
- No shared Button, Input, Field, Card, Badge, Alert, Table, Dialog, Tabs, Pagination, Skeleton, EmptyState, ErrorState, Money, or PageHeader.

**Consequence:** every new page re-implements the same markup, states, and accessibility; token migration cost multiplies with each copy; a theme cannot change a button without editing 85 call sites.

**Fix (L):** ship the atom/molecule layer defined in `DESIGN-SYSTEM-SPEC.md` §4, migrate the highest-duplication surfaces first (auth, admin forms, admin lists), and add a manifest test so new components are classified.

---

### DS-M02 — Surfaces are partial, and most screen defaults are page-local (Medium)

**Evidence**

- **10** screen contracts exist (`src/themes/screen-contracts.ts:112-121`) and all **10** routes are wired through `CommerceScreen` (8 directly + Terms/Privacy via `LegalDocumentView`).
- Only **2** screens have a pack implementation: `LandingScreen` and `CatalogScreen` in `src/themes/screens-packs/editorial-reference/index.ts:5,28,52-54`.
- Every other screen is a **page-local fallback**: `page.tsx:171-200`, `catalog/page.tsx:223`, `products/[slug]/page.tsx:256`, `checkout/page.tsx:208`, `orders/[orderNumber]/page.tsx:147`, `about/page.tsx:57`, `contact/page.tsx:34`, `faq/page.tsx:68`.
- No contract exists for **Cart**, **Account**, **Auth (login/register)**, **Owner setup**, **Admin**, **Error/NotFound/Loading**, or **Checkout regions** (summary, consent, shipping).
- Admin is the largest gap: **28** TSX files, **26** with palette classes, and a **148-line** hardcoded shell (`admin/layout.tsx`) carrying **36** palette utilities and 12 repeated nav-link class strings.
- `account/page.tsx` is 277 lines; `admin/orders/[orderNumber]/page.tsx` is 315; `admin/settings/legal/page.tsx` is 334; `product-details-form.tsx` is 422.

**Consequence:** a theme pack can replace 2 of 10 storefront screens and none of admin/account/auth. Surfaces drift because there is no contract to test against; a page-local fallback can silently diverge from the screen contract.

**Fix (L):** add the surface contracts and default implementations in `DESIGN-SYSTEM-SPEC.md` §5, starting with `AdminTemplate`/`AdminShell` and the four auth/error surfaces.

---

### DS-M03 — Slot contract drift (Medium)

**Evidence**

- `PromoBar` is a declared `StorefrontSlotName` and has a props entry (`src/themes/types.ts:66`, `slot-contracts.ts:75`), but it is rendered directly inside Header: `src/components/layout/header.tsx:34` → `<PromoBar />`. It is never rendered through `<StoreSlot>`.
- `CartDrawerSlotProps` exists (`slot-contracts.ts:51`) but `CartDrawer` is **not** in `StorefrontSlotName` (`types.ts:65-84`) and not in the registry; it is mounted directly in the layout (`layout.tsx:89`).
- 13 declared slot names; 12 `<StoreSlot>` usages; `PromoBar` is the only one with zero usages.
- Only one bundled pack exercises slot overrides (`atelier-sample`); one pack exercises screens (`editorial-reference`).

**Consequence:** the override API is inconsistent (two ways to render a region), merchants cannot replace the promo bar or cart drawer, and the closed union stops being a reliable inventory of replaceable regions.

**Fix (M):** either register `PromoBar`/`CartDrawer` as real slots (preferred) or remove them from the contract; add a test that every declared slot name has at least one `<StoreSlot>` usage or an explicit “reserved” annotation.

---

### DS-M04 — Token families are incomplete (Medium)

**Evidence**

- `ThemeColorTokens` has 19 colors; `ThemeTypographyTokens` has **3 families + 2 heading values**; `ThemeShapeTokens` has 5 radii; `ThemeLayoutConfig` has 8 flags. There are no spacing, type-scale, elevation, motion, layout/container, z-index, density, or component tokens (`src/themes/types.ts:3-63`).
- Visual values live in utilities instead: **52** `shadow-sm`, **32** `shadow-xs`, 3 `shadow-md`; **110** `rounded-md`, **85** `rounded-xl`, **76** `rounded-lg`; **288** `text-xs`, **271** `text-sm`; **42** arbitrary values, including 22 `text-[11px]` and 17 `text-[10px]`.
- Container width is repeated: **15** `max-w-7xl`, plus 9 other `max-w-*` choices across surfaces.
- **7** inline `style={{…}}` usages bypass the token layer entirely.
- No focus/selection/disabled/overlay/skeleton/chart tokens; no dark-mode surface scale; no admin density scale.

**Consequence:** a theme cannot change spacing rhythm, type scale, elevation, density, or page width; admin and storefront cannot share a visual language; adding components adds more one-off values.

**Fix (L):** add the token families in `DESIGN-SYSTEM-SPEC.md` §3.6, migrate `text-[10px]/[11px]`, shadows, radii, and containers to tokens, and add a completeness test.

---

### DS-M05 — No governance, and `ThemeLayoutConfig` is dead (Medium)

**Evidence**

- Theme tests cover activation and pack validation only (`tests/unit/theme-activation.test.ts`, `tests/unit/theme-pack.test.ts`); no token completeness, contrast, palette-class, or component-manifest test.
- `grep` for `headerStyle|heroVariant|cardStyle|showPromoBar|showTrustStrip|showBrandStory|showFaqPreview|showNewsletter` outside `types.ts`/`presets.ts` returns **zero** consumers.
- `allowRuntimeThemePreview` is unused.
- No lint rule or verification script forbids palette classes or raw interactive elements.
- Theming e2e covers fallback/override only (`tests/e2e/theme-fallback.spec.ts`, `theme-override.spec.ts`).

**Consequence:** every finding above can silently return after one merge; the audit is not reproducible without a human rereading 68 files.

**Fix (M):** add the four gates in `DESIGN-SYSTEM-SPEC.md` §8 (token completeness + contrast, palette lint, component manifest, surface contract tests) and wire them into `npm run verify`.

---

### DS-L01 — Theming prompts describe a contract that does not exist (Low)

**Evidence**

- `docs/prompts/THEME_EXTRACTION_PROMPT.md:9` asks an agent to “identify color tokens: primary, secondary, accent, background, surface, border, muted”. `secondary` does not exist in `ThemeColorTokens`; `background` and `surface` are not separate token names in the contract; no full required list, no contrast target, no validation step.
- `docs/prompts/STEP_1_GENERATE_COMMERCE_SCREENS_PROMPT.md:13-35` lists partial props and omits the component standard, token rules, empty/loading/error states, accessibility, and the legal/checkout invariants (those are only in Step 2).
- `THEME_IMPORT_PROMPT.md` is 12 lines and does not mention token completeness, generated CSS, or the forbidden-class rule.
- There is no prompt for adding a component or for re-running this audit.

**Consequence:** agents generate packs and screens that validate structurally but violate the design-system contract; the prompts institutionalize the drift.

**Fix (S):** replace the four prompts and add `COMPONENT_BUILD_PROMPT.md` + `DESIGN_SYSTEM_AUDIT_PROMPT.md` (provided in the plan artifact `PROMPTS.md`).

---

### DS-L02 — Documentation and config comments drift from the code (Low)

**Evidence**

- `tailwind.config.ts:3-5` says “Batch 05 expands this into the full token scale; components must reference semantic tokens, never hardcoded brand values.” Neither half is true today.
- `README.md:34` claims “Semantic design tokens built on Tailwind CSS complying with WCAG 2.2 AA.” The tokens exist; the UI does not consume them; contrast is not tested.
- `THEMING_SPEC.md:156-182` teaches inline `style={{ backgroundColor: "var(--surface-card)" }}`. Inline styles are not tokenized, are harder to audit, and bypass the utility layer the standard requires.
- `THEMING_SPEC.md:192-205` describes the ten screens and slot wiring accurately, but does not state that only two screens have bundled implementations and that every other default is page-local.
- The ADR-030 doc-touch matrix does not name the design-system standard or audit; a token/component change would not be forced to update them.

**Consequence:** the documents describe the intended system, not the shipped one; the next agent will trust them and reproduce the gap.

**Fix (S):** update `THEMING_SPEC.md`, `README.md`, `tailwind.config.ts` comments, ADR-030 matrix, and add the new standard to the documentation index.

---

### DS-L03 — Config boundary blur (Low; cross-ref `STOREFRONT-AUDIT.md` F-C03)

**Evidence**

- `src/config/store.config.ts` mixes brand identity, merchandise policy (`freeShippingThresholdInCents`, `returnWindowDays`), features, inventory thresholds, navigation, and a separate `activeThemeConfig` export.
- The free-shipping policy is implemented three times: copy, `CartDrawer.tsx:17` (`storeConfig.merch.freeShippingThresholdInCents = 10000`), and `modules/checkout/service.ts:38` (`CHECKOUT_SHIPPING_IN_CENTS = 500`).
- Components resolve copy through `useTranslations` in some places and hardcoded English in others (e.g., `booking-slot-picker.tsx:85,86,88,92`).

**Consequence:** a token/theme pack cannot change policy copy or values safely; changing the shipping promise requires a code audit. The behavioural bug is owned by `STOREFRONT-AUDIT.md` F-C03; this finding records only the **config-boundary** aspect.

**Fix (M):** split `storeConfig` into `brand`, `policy`, `features`, and `navigation`; expose policy as a server-resolved read model; keep pure visual tokens in the theme layer.

---

## 3. Per-surface evaluation

Each row evaluates **only** contract/token/component coverage. Authz, data, and business correctness are out of scope here.

| Surface                       | Screen contract                                        | Regions/slots                | Tokens consumed                   | Shared components        | States                                                                           | Verdict     |
| ----------------------------- | ------------------------------------------------------ | ---------------------------- | --------------------------------- | ------------------------ | -------------------------------------------------------------------------------- | ----------- |
| Landing `/`                   | `LandingScreen` ✅                                     | 7 slots ✅                   | ❌ palette                        | ❌ page-local fallback   | empty/error partial                                                              | **Partial** |
| Catalog `/catalog`            | `CatalogScreen` ✅                                     | `ProductCard` ✅             | ❌ palette                        | ❌ page-local fallback   | empty ✅ (both no-results and empty-catalog variants, since ISS-217), loading ❌ | **Partial** |
| PDP `/products/[slug]`        | `ProductDetailScreen` ✅                               | media + booking ✅           | ❌ palette                        | ❌ 458-line client       | stock ✅, error ❌                                                               | **Partial** |
| Cart drawer                   | ❌ none                                                | ❌ props orphaned            | ❌ palette (42)                   | ❌ monolithic            | empty ✅ (shared `CartEmptyState` with `/cart`, since ISS-217)                   | **Missing** |
| Checkout `/checkout`          | `CheckoutScreen` ✅                                    | ❌ no summary/consent region | ❌ palette (32)                   | partial (`LegalConsent`) | error ✅                                                                         | **Partial** |
| Order `/orders/[orderNumber]` | `OrderConfirmationScreen` ✅                           | ❌                           | ❌ palette                        | ❌ page-local            | ❌                                                                               | **Partial** |
| About/Contact/FAQ             | `InstitutionalPageScreen` ✅                           | ❌                           | ❌ palette                        | partial                  | ❌                                                                               | **Partial** |
| Legal ×6                      | `TermsScreen`/`PrivacyScreen` ✅ + `LegalDocumentPage` | legal boundary ✅            | ❌ palette                        | `LegalDocumentView`      | draft/integrity ✅                                                               | **Partial** |
| Account `/account`            | ❌ none                                                | ❌                           | ❌ palette (58)                   | ❌ 277-line page         | tabs ✅                                                                          | **Missing** |
| Auth `/login`, `/register`    | ❌ none                                                | ❌                           | ❌ **invalid** `primary-600`      | ❌ copied inputs         | ❌                                                                               | **Missing** |
| Admin `/admin/**`             | ❌ none                                                | ❌                           | ❌ palette (26/28 files)          | ❌ 148-line shell        | partial                                                                          | **Missing** |
| Owner setup                   | ❌ none                                                | ❌                           | ❌ palette (31)                   | ❌                       | ❌                                                                               | **Missing** |
| 404 / error / loading         | ❌ none                                                | ❌                           | ❌ broken `text-muted-foreground` | ❌                       | not-found only                                                                   | **Missing** |

**Surface-level observations**

1. The **screen contract** is a good idea and should be preserved. The defect is that the default implementation is not a reusable surface module; it is inline page markup, so no pack can extend it and no test can pin it.
2. **Regions are inconsistent**: the landing page composes 7 regions, the PDP composes 2, checkout composes 0 at the contract level, and admin composes none. A surface contract without a region map is only a naming convention.
3. **State coverage is inverted**: the most important empty/error/loading states live in the surfaces with no contract (admin, account, auth), while the storefront pages have partial states.

---

## 4. Token inventory — what exists vs. what is missing

| Family                    | Current                                    | Missing (required by the standard)                                                             |
| ------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| **Color — surface**       | page, card, elevated, muted                | sunken, inverse, overlay, hover, selected, disabled, nav                                       |
| **Color — foreground**    | default, muted, subtle, inverse            | on-brand, on-status, link/hover, disabled, nav                                                 |
| **Color — brand/action**  | primary, primary-hover, primary-fg, accent | primary-active, accent-fg, secondary action pair                                               |
| **Color — status**        | 4 base colors                              | bg/border/fg variants for each; selection                                                      |
| **Color — border**        | subtle, default, strong                    | interactive, disabled, inverse                                                                 |
| **Color — focus/overlay** | `--focus-ring` only (not wired)            | ring-offset, ring-width, backdrop, focus-inverse                                               |
| **Color — data/skeleton** | none                                       | chart-1…5, skeleton-base/highlight                                                             |
| **Typography**            | 3 families, heading tracking/weight        | size scale + line heights, body tracking, weight scale, prose, numeric/tabular                 |
| **Spacing**               | none (Tailwind defaults only)              | primitive scale + semantic page/section/stack/inline/card/field/table                          |
| **Shape**                 | 5 radii                                    | border widths, ring width/offset, semantic control/card/overlay radii                          |
| **Elevation**             | none                                       | shadow-xs…overlay                                                                              |
| **Motion**                | none                                       | duration fast/base/slow, standard/emphasized/exit easings, reduced-motion                      |
| **Layout**                | 8 dead flags                               | container widths, gutter, header height, z-index scale                                         |
| **Component**             | none                                       | control heights/padding, card padding, table row/cell, badge, dialog widths, icon/avatar sizes |
| **Modes/density**         | `.dark` emitted, never applied             | light/dark/system, high-contrast, compact/comfortable density                                  |

**Hardcoded → token mapping (representative, used by the migration codemod):**

| Current                                   | Target                                                      |
| ----------------------------------------- | ----------------------------------------------------------- |
| `text-zinc-900`, `text-slate-900`         | `text-fg-default`                                           |
| `text-zinc-500/600`, `text-slate-500/600` | `text-fg-muted`                                             |
| `text-zinc-300/400`, `text-slate-400`     | `text-fg-subtle`                                            |
| `bg-white`, `bg-zinc-50`                  | `bg-surface-page`, `bg-surface-muted`                       |
| `bg-zinc-100`                             | `bg-surface-elevated`                                       |
| `bg-zinc-900 text-white`                  | `bg-brand-primary text-brand-primary-fg`                    |
| `border-zinc-200`, `border-slate-200`     | `border-border-subtle`                                      |
| `border-zinc-300`, `border-slate-300`     | `border-border-default`                                     |
| `bg-emerald-50 text-emerald-700`          | `bg-status-success-bg text-status-success-fg`               |
| `bg-red-50 text-red-700`                  | `bg-status-error-bg text-status-error-fg`                   |
| `rounded-md/lg/xl`                        | `rounded-control/card/overlay`                              |
| `shadow-xs/sm/md`                         | `shadow-elevation-xs/sm/md`                                 |
| `text-[10px]`, `text-[11px]`              | `text-2xs` (11px) or `text-3xs` (10px), from the type scale |
| `max-w-7xl px-4 sm:px-6 lg:px-8`          | `container-page` + `px-gutter`                              |
| `h-9/10/11`, `px-4 py-2`                  | `h-control-sm/md/lg`, `px-control`                          |

---

## 5. Roadmap

The order is chosen so each sprint leaves the repository in a coherent state and does not require re-migrating the same files twice.

### Sprint 0 — Repair the contract (1 week)

1. One token vocabulary + `-rgb` companions + Tailwind mapping.
2. Generated CSS for bundled presets and packs; remove the inline `<style>`.
3. `data-theme` / `data-mode` / `data-density` on `<html>` from a cookie; body uses tokens.
4. Fix every invalid utility in auth/admin/booking/not-found.
5. Atom baseline: `Button`, `Input`, `Textarea`, `Select`, `Field`, `Label`, `Card`, `Badge`, `Alert`, `Spinner`, `Skeleton`, `EmptyState`, `ErrorState`.
6. Token completeness + contrast + palette-lint tests; docs/prompts updated.

**Exit:** a preset switch visibly changes the body, buttons, inputs, and cards; no invalid token utility remains; `npm run verify` passes.

### Sprint 1 — Admin surface and forms (2 weeks)

1. `AdminTemplate`/`AdminShell`, `AdminPageHeader`, `AdminDataTable`, `AdminFilterBar`, `AdminEmptyState`, `AdminFormSection`, `AdminStatCard`, `AdminStatusBadge`.
2. Migrate the 28 admin TSX files, starting with product create/edit, inventory, orders, and customers.
3. Migrate auth (`login`, `register`), owner setup, account.
4. Add surface contract tests and manifest coverage.

**Exit:** admin/account/auth use zero palette classes; one shell; density switch works.

### Sprint 2 — Storefront surfaces and slots (2–3 weeks)

1. `StorefrontTemplate`, `CheckoutTemplate`, `AuthTemplate`, `LegalTemplate`, `ErrorTemplate`.
2. Default screen implementations for all 10 contracts, extracted from the page-local fallbacks.
3. Register `PromoBar`, `CartDrawer`, `CheckoutSummary`, `PdpBuyBox`, `AdminSidebar`, `AdminPageHeader` as real slots (or remove from the contract).
4. Apply the ISS-200 type, spacing, elevation, motion, layout, and component-geometry tokens in consuming surfaces; ISS-205 owns adoption and density migration, not a second token foundation.
5. Replace the page-local `ProductDetailClient` with PDP organisms.

**Exit:** a theme pack can replace any screen or declared region without touching a page; every surface has empty/loading/error/unauthorized states.

### Sprint 3 — Governance and distribution (1 week)

1. Flip palette/raw-element lint from warn to error.
2. Component catalog/manifest + docs.
3. Optional visual regression: theme × mode × density snapshots for the top 8 surfaces.
4. Update the downstream starter distribution (`STARTER-UPGRADES.md`) with the token migration.

**Exit:** the rules are enforced by CI, not by review memory; the audit can be re-run mechanically.

---

## 6. Suggested issue specs

| ID        | Title                                                                                 | Scope                                                                                                                            | Acceptance (summary)                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `ISS-200` | Full §3.3 token foundation + generated CSS                                            | token types/values/validation, generator, Tailwind mappings, server activation, tests                                            | all color and non-color token families; both color modes and densities; CSS freshness/size, contrast, removal of legacy `layout` field |
| `ISS-201` | Primitive component library (atoms)                                                   | `src/components/ui/*`, `cn`/CVA deps, manifest                                                                                   | Button/Input/Textarea/Select/Field/Label/Card/Badge/Alert/Spinner/Skeleton/EmptyState/ErrorState; variants, states, a11y tests         |
| `ISS-202` | Migrate auth, owner setup, and admin forms to atoms                                   | login/register/setup/admin product forms                                                                                         | zero palette classes; labels/errors/focus correct; unit + e2e                                                                          |
| `ISS-203` | Admin surface contracts                                                               | `AdminTemplate`, `AdminShell`, `AdminPageHeader`, `DataTable`, `FilterBar`, `EmptyState`; 28 pages                               | one shell; all 28 pages use it; density switch; contract tests                                                                         |
| `ISS-204` | Storefront templates, default screens, and slot gaps                                  | screens/slots, templates, PDP organisms                                                                                          | 10 default screens; every declared slot has a usage; PromoBar/CartDrawer resolved                                                      |
| `ISS-205` | Token adoption + density migration: type, space, elevation, motion, layout, component | component consumers / surface CSS                                                                                                | use ISS-200 §3.3 tokens to migrate arbitrary values and apply compact geometry; no duplicate token foundation                          |
| `ISS-206` | Theming prompts and docs rewrite                                                      | `docs/prompts/*`, `THEMING_SPEC.md`, `README.md`, ADR-030 matrix                                                                 | prompts match the standard; docs match the code; component catalog                                                                     |
| `ISS-207` | Design-system governance gates                                                        | `scripts/audit/design-system.ts`, tests, CI                                                                                      | palette lint, raw-element lint, manifest coverage, surface contract tests in `npm run verify`                                          |
| `ISS-208` | Config boundary split                                                                 | `store.config.ts`, policy read model                                                                                             | brand/policy/features/navigation separated; free-shipping single source (with F-C03)                                                   |
| `ISS-210` | Component catalog + contributor guide + anti-duplication                              | `COMPONENT-CATALOG.md` (generated), `DESIGN-SYSTEM-CONTRIBUTING.md`, `AGENTS.md`/`WORKFLOW.md`/issue/PR templates, `manifest.ts` | catalog generated from manifest; agent entry points force it; no-duplicate preflight in review; onboarding dry-run passes              |

**Numbering:** `ISS-200…ISS-208` and `ISS-210` are allocated by `ISSUES.md` to this audit block
(`ISS-209` is reserved for visual regression); the next free block is `ISS-211+`.

---

## 7. Cross-references (do not re-file)

| Finding                                          | Owner                                  | Relationship                                                                             |
| ------------------------------------------------ | -------------------------------------- | ---------------------------------------------------------------------------------------- |
| Inactive variants still visible on PDP (`F-C02`) | `STOREFRONT-AUDIT.md`                  | A surface/token fix will touch the PDP; behaviour stays with the storefront audit.       |
| Free shipping `$500` vs `$100` (`F-C03`)         | `STOREFRONT-AUDIT.md`                  | DS-L03 records the config boundary; the bug is F-C03.                                    |
| Checkout identity `userId` (`U-C01`/`G-C06`)     | `ACCOUNT-AUDIT.md` / `GLOBAL-AUDIT.md` | Route/action, not design system.                                                         |
| Dashboard adjust/product-create (`C-01`, `C-02`) | `DASHBOARD-AUDIT.md`                   | Fixed by `ISS-170`; only the form markup is in scope here.                               |
| CSP inline style/script (`ISS-161`)              | `GLOBAL-AUDIT.md` §8                   | The current `<style>` injection must go; the standard makes it build-time CSS.           |
| ISR/CDN (`ISS-162`)                              | `GLOBAL-AUDIT.md` §9                   | Theme CSS should be static and cacheable; no per-request style.                          |
| Next 16 upgrade (`ISS-160`)                      | `GLOBAL-AUDIT.md` §6                   | Tailwind 4 (`@theme`) can follow the Next 16 upgrade; the standard is v3-compatible now. |
| Observability (`ISS-158`)                        | `GLOBAL-AUDIT.md` §3                   | No design-system dependency; do not couple.                                              |

---

## 8. Planned / out of scope (honest deferrals)

| Area                                 | Why deferred                                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Storybook / component explorer       | A `/dev/design` route is cheaper in this stack; decide after Sprint 1. Not required to prove the contract.                            |
| Visual regression tooling            | Valuable after the token contract stabilizes; automating it now would snapshot the broken state.                                      |
| Figma / DTCG round-trip              | The standard adopts DTCG-compatible naming and aliases, but no Figma pipeline exists.                                                 |
| Multi-tenant per-store branding      | The current model is one theme per deployment. Per-store theming needs a data model and a CSP-safe CSS delivery design; out of scope. |
| Email templates, PDFs, OG images     | They are not React surfaces in this repository; a separate token export may be needed later.                                          |
| Charts / rich text / command palette | Listed in the future capability map; not needed for the commerce flows.                                                               |
| RTL / locale-specific typography     | i18n is `en`/`es-MX`; logical properties are required in new components, but a full RTL pass is deferred.                             |
| Dependency licence review            | Explicitly out of scope for every audit.                                                                                              |

---

## 9. Evidence index

```bash
# revision
git rev-parse --short HEAD                                  # 79aa8eb

# inventory
find src/components -name '*.tsx' | wc -l                   # 30
find src/components -name '*.tsx' -exec cat {} + | wc -l    # 2681
find 'src/app/[locale]' -name 'page.tsx' | wc -l            # 41
find 'src/app/[locale]' -name 'page.tsx' -exec cat {} + | wc -l  # 5625
find 'src/app/[locale]/admin' -name '*.tsx' | wc -l         # 28
wc -l 'src/app/[locale]/admin/layout.tsx'                   # 148

# token / palette evidence
grep -rhoE '\b(bg|text|border|ring|from|to|via|fill|stroke|divide|outline|shadow)-(slate|zinc|gray|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-[0-9]{2,3}\b' src --include='*.tsx' | wc -l   # 1240
grep -rEl '…same pattern…' src --include='*.tsx' | wc -l    # 68
grep -rn "var(--" src --include='*.tsx' | wc -l             # 0
grep -rn -- "--primary" src/app/globals.css                 # none
grep -rn "bg-primary-600" src --include='*.tsx' | wc -l     # 22

# element duplication
grep -rhoE '<(button|input|select|textarea|table|dialog)\b' src --include='*.tsx' | sort | uniq -c
grep -rn "mt-1 block w-full rounded-lg border border-neutral-300" src --include='*.tsx' | wc -l  # 14

# surface wiring
grep -rn "<CommerceScreen" 'src/app/[locale]' --include='*.tsx' | wc -l   # 8 direct (+2 via LegalDocumentView)
grep -rn "<StoreSlot" 'src/app/[locale]' --include='*.tsx' | wc -l        # 12
grep -rn "PromoBar" src --include='*.tsx' --include='*.ts'                 # header.tsx:34 direct
grep -rn "CartDrawer" src/themes                                            # props only, no slot name

# token families / visual utilities
grep -rhoE '\bshadow-(2xs|xs|sm|md|lg|xl|2xl|none)\b' src --include='*.tsx' | sort | uniq -c
grep -rhoE '\brounded-(none|sm|md|lg|xl|2xl|3xl|full)\b' src --include='*.tsx' | sort | uniq -c
grep -rhoE '\btext-\[[^]]+\]' src --include='*.tsx' | sort | uniq -c
grep -rn "style={{" src --include='*.tsx' | wc -l            # 7

# dead config
grep -rn "setThemeId\|useStoreTheme\|allowRuntimeThemePreview" src
grep -rn "headerStyle\|heroVariant\|cardStyle\|showPromoBar\|showTrustStrip\|showBrandStory\|showFaqPreview\|showNewsletter" src
```

---

## 10. What is genuinely good (do not break)

1. **The registry/pack mechanism is sound.** `StorefrontSlotName` is a closed union, `validateThemePack`/`validateCommerceScreensPack` reject bad packs, and `StoreSlot` resolves an override with a typed fallback. Keep this shape.
2. **The screen contract has the right boundary.** Screens receive serializable data and a locale; they do not fetch. That is exactly the surface standard's rule — the problem is adoption, not design.
3. **The legal boundary is exemplary.** `LegalDocumentPage` owns DB-backed content; screen overrides receive safe `children`; warnings stay outside the override; the footer identity is server-resolved. A design-system refactor must not weaken this.
4. **Checkout consent is a reusable control with real invariants.** `LegalConsent` and the unchecked terms/privacy requirement must survive any screen replacement.
5. **`store.config` already externalizes brand/navigation.** The config boundary needs splitting, not deletion.
6. **Three presets with light/dark and a tested activation path** are a strong foundation; the work is connecting them to the UI.
7. **The existing e2e theme tests** prove fallback/override behavior; they are a good base for the token/mode matrix.

---

## 11. Method limits and coverage gaps

- Static analysis of source and docs only; no screenshot diff, no browser inspection of computed colors.
- No production data, no live provider dashboard, no real customer PII.
- Vendor UI, generated HTML in emails/PDFs, and third-party scripts were not audited.
- The count of “palette-class occurrences” is a lexical count of Tailwind color utilities in TSX; it excludes runtime CSS, inline styles, and SVG fills defined in assets.
- Contrast was **not** measured in this audit; it is a required automated test in `ISS-200`/`ISS-207`, not a claim made here.
- Any claim that depends on a rendered pixel (e.g., “the button is invisible”) is stated as “the class generates no/invalid CSS”, which is verifiable statically.

---

## 12. Implementation addendum — 2026-12-06

This addendum records the current ISS-200 work without rewriting the original audit snapshot above.

- ISS-200 now owns the complete §3.3 foundation: typed/validated color, typography, spacing, shape,
  elevation, motion, layout, geometry, and density values; generated Tailwind-compatible CSS; and
  `data-theme` / `data-mode` / `data-density` server activation. The obsolete page-composition
  `ThemePreset.layout` field and values are removed; the §3.3 layout token family is exposed separately
  as `ThemePreset.layoutTokens`. Presets are visual-only; screen/slot packs own composition overrides.
- ISS-205 is narrowed to token adoption/migration and compact-density use. It must not redefine types,
  preset foundations, CSS generation, or Tailwind mappings.
- Post-merge verification on `cd267d9` (including `origin/main` at `b6cd9cb`): `npm run typecheck`,
  `npm run lint`, `npm run test:unit` (72 files / 868 tests), `npm run theme:check` (75,439 bytes;
  8,106 bytes gzip), and `npm run build` (22/22 static pages) pass. The settings audit and evidence
  hygiene checks also pass with their existing warnings.
- Using `docs/guides/SANDBOX-TOOLCHAINS.md`, this sandbox now has Chromium 158.0.8127.0 from
  `@sparticuz/chromium@158.0.0` and an isolated PostgreSQL 19.0 instance from
  `@embedded-postgres/linux-x64@19.0.0-beta.20` on port 5433. Migrations plus the three documented
  seed steps pass. These files/data live under `/tmp`; no production or remote database was used.
- With a temporary sandbox Playwright config, `npx playwright test --config=playwright.local.config.ts
tests/e2e/theme-token-contract.spec.ts --retries=0` passes (2/2). The fixture now measures the
  emitted `--control-height-md` variable directly; unit coverage separately compiles the Tailwind
  `h-control-md` mapping. The first full E2E run lacked Mailpit and had a contact-notification
  failure. After adding the local service stubs documented in `docs/guides/SANDBOX-TOOLCHAINS.md`,
  full local production-build E2E passes 47 tests with 1 skipped (the theme-override test, which
  passes separately with `THEME_PACKS=atelier-sample`). The contact notification flow now passes.
- The documented Mailpit HTTP and s3rver stubs unblock the exercised local email/storage paths;
  they are limited test substitutes, not full Mailpit/MinIO or production-service validation.
  With them, `npm run test:integration` reaches 44/45 files and 206/207 tests. The remaining failure
  is the legal-documents parent-delete SQLSTATE assertion. This sandbox uses PostgreSQL 19.0 beta,
  not CI PostgreSQL 16. `npm run verify` has not been completed.
- This is implementation evidence, not a completion declaration for ISS-200. The token-contract
  browser smoke now passes, but full integration/runtime verification remains outstanding; do not
  mark the issue Done until the required full gates are green with captured evidence.

---

## 13. Implementation addendum — 2026-12-06 (ISS-201 atoms)

This addendum records the ISS-201 implementation against the same rules as §12: it does not
rewrite the original snapshot, and it does not claim verification the gates have not produced.

### DS-M01 — no shared component layer: atoms built

`src/components/ui/` now holds the atom library and its manifest entries:

| Group                 | Files                                                                                | Notes                                                                                                                                                                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Actions               | `button.tsx`, `icon-button.tsx`                                                      | `type="button"` default; `loading` sets `aria-busy`/`aria-disabled` and blocks activation **without** the native `disabled` attribute, so focus is never dropped; `IconButton` requires `aria-label`/`aria-labelledby` in its prop type.                                     |
| Form controls         | `input.tsx`, `textarea.tsx`, `select.tsx`, `checkbox.tsx`, `radio.tsx`, `switch.tsx` | Native element first. `select` stays native (the custom listbox is still deferred to the headless-primitive decision). `switch` is a native checkbox with `role="switch"`. `radio` intentionally omits `aria-invalid` (invalid on `role="radio"`; the group owns the error). |
| Fields                | `label.tsx`, `field.tsx`                                                             | `Field` generates or accepts one `id`, wires `htmlFor` + `aria-describedby` (hint before error) + `aria-invalid`, and renders the error in a `role="alert"` region.                                                                                                          |
| Surfaces and status   | `card.tsx`, `badge.tsx`, `alert.tsx`                                                 | `Card` composes explicit header/content/footer parts and never fakes a control; `Alert` maps `live` to `role="status"`/`role="alert"`/none; the dismiss control cannot be rendered without an accessible name.                                                               |
| Loading and utilities | `spinner.tsx`, `skeleton.tsx`, `separator.tsx`, `visually-hidden.tsx`                | `Spinner` announces a labelled `role="status"`; `Skeleton` is `aria-hidden` and reserves the box; `Separator` is decorative unless `decorative={false}`; `VisuallyHidden` uses `sr-only`, not `display:none`.                                                                |
| Data                  | `money.tsx`, `table.tsx`                                                             | `Money` renders from integer minor units through the single formatter; the table primitives default `scope` (`col`/`row`), expose `aria-sort`, and report `data-labelled` when neither a caption nor `aria-label` names the table.                                           |
| Region states         | `empty-state.tsx`, `error-state.tsx`, `page-header.tsx`                              | The three molecules the issue lists under `ui/`. `ErrorState` is `role="alert"`; `EmptyState` is not; both take the action as a node so they cannot become a second Button.                                                                                                  |

Supporting files: `src/lib/cn.ts` (clsx + a tailwind-merge instance extended with the §3.4 token
families, so `shadow-xs shadow-overlay`, `max-w-page max-w-prose`, and `h-control-md h-full` resolve
instead of both surviving), `src/components/ui/control-styles.ts` (shared focus/disabled/geometry
fragments), and `src/components/ui/clone-slot.ts` (`asChild` prop and handler merging).

**One formatter, two consumers.** `Money` is an atom and may not import `@/modules/*`, while §4.8
requires a single formatter. The formatter moved to `src/lib/money.ts`; `@/modules/pricing/calculator`
re-exports it, so existing call sites keep one implementation and no `toFixed` path remains.

**Dependency note.** `clsx`, `tailwind-merge`, and `class-variance-authority` were already decided in
ADR-034 §Consequences; this issue adds them at the pin the ADR describes. No new overlay/menu library
was added, so the "no overlay primitives" scope holds.

### What the atoms do **not** change

- `DS-H02` (1,240 palette classes) is untouched: no page was migrated (ISS-202/203/204 own that), and
  the domain organisms still carry `migration pending` in the catalog.
- `DS-H03` (inert modes) is untouched: atoms consume the tokens ISS-200 emits, but nothing in this
  issue changes the document shell or the theme switcher.
- The storefront/admin visual result is unchanged by design — nothing imports the atoms yet.

### Gates added with the atoms

`tests/unit/components/atom-contract.test.ts` enforces, on executable source only (comments are
stripped so prose may name a forbidden thing without failing the gate):

1. import boundary — no `@/modules`, `@/app`, `@/infrastructure`, `server-only`, env, or DB import in
   `ui/*`;
2. no `"use client"`, no `window`/`document`/`localStorage` access;
3. no `dangerouslySetInnerHTML`;
4. no palette class, hex colour, `dark:` variant, or `style={{…}}`;
5. no `outline-none` without a `focus-visible` replacement;
6. every `ui/*.tsx` file has a manifest entry, every manifest `ui/` path exists, and the metadata is
   non-empty (with `VisuallyHidden` the one declared token-free exception).

`npm run catalog:check` covers the generated catalog: the script now distinguishes
`migration pending` (pre-atom, no tokens) from `none (utility only)` (post-token, deliberately token
free) instead of collapsing both into one label.

### Status of this addendum

`Implemented (unverified)` at the full-gate level: `npm run typecheck`, `npm run lint`,
`npm run catalog:check`, and `npm run test:unit` (including the 165 component assertions) pass
locally. Integration, build, and browser gates are CI's to produce; `ISS-200`'s tracker state also
needs reconciling (its spec file carries no `Status` line, so `scripts/sync-issue-state.ts` treats it
as open work).

---

## 14. Tracker reconciliation — 2026-12-06 (ISS-200/ISS-201 closed, EPIC-014 remainder statused)

**Why this is here.** §12 and §13 both end by noting that `ISS-200`'s spec carried
no `Status` line and that the tracker therefore read it as open work. That was
true, and the same defect ran across the whole EPIC-014 remainder: nine specs
(`ISS-202`…`ISS-208`, `ISS-210`) had no `Status` line at all, so every one of them
was indistinguishable from unstarted work. This addendum records what shipped and
what each remaining spec is now.

### Shipped and closed

| Spec                                       | Issue | Evidence                                                                             |
| ------------------------------------------ | ----- | ------------------------------------------------------------------------------------ |
| `ISS-200` — token contract + generated CSS | #106  | PR #122; CI run 47673317562 (`783366e`); post-merge `main` run 47704502344           |
| `ISS-201` — atoms, manifest, catalog       | #107  | PR #123 → `3fd9963` (9/9 checks, run 47703379502); post-merge `main` run 47704502344 |

### DS-H01 was already partly fixed before the migration issues started

`ISS-202`'s body and this document's §2.1 both say the auth/admin screens "have no
button background, no input border, and no visible focus ring". **That is no
longer true, and it was not true when `ISS-202` was written.** Measured on
`main@3fd9963`, the invalid utilities DS-H01 named are at zero repo-wide:

| Utility                                          | Occurrences |
| ------------------------------------------------ | ----------- |
| `bg-primary-600`                                 | 0           |
| `bg-surface` (bare — not in the Tailwind config) | 0           |
| `text-primary-foreground`                        | 0           |
| `bg-primary` (bare)                              | 0           |
| `text-surface-foreground`                        | 0           |
| `border-border` (bare)                           | 0           |

ISS-200 removed them. `login/page.tsx` now renders `bg-brand-primary` with
`focus-visible:outline-focus`, which is valid.

**Consequence for the migration issues.** `ISS-202`'s AC-01 has two halves and its
"invalid utilities" half is already satisfied. The work that remains is the
palette → token migration: **121** hardcoded palette classes across the five files
it names (89 neutral-toned, 32 status-toned; `product-details-form` 33,
`admin/setup` 42, `admin/products/new` 23, `login` 13, `register` 10). §2.2
(DS-H02) counted 1,240 palette classes in 68 files, so `ISS-202` moves ~10% of the
palette debt and `ISS-203`/`ISS-204` own the rest. Do not read "auth screens
migrated" as "the UI is themed".

### Remaining EPIC-014 specs, now statused

| Spec      | Issue | Status                        | Why                                                                                   |
| --------- | ----- | ----------------------------- | ------------------------------------------------------------------------------------- |
| `ISS-202` | #108  | Ready                         | Atoms landed in #123; both duplicate string targets present                           |
| `ISS-203` | #109  | Ready                         | Composes the atoms from #123                                                          |
| `ISS-204` | #110  | Ready                         | Composes the atoms from #123                                                          |
| `ISS-205` | #111  | Backlog (blocked)             | Consumes token families whose migration sites belong to #203/#204                     |
| `ISS-206` | #112  | Ready                         | Catalog/manifest/docs from #123 are what it must match                                |
| `ISS-207` | #113  | Ready                         | Gates it wires into `verify` need the manifest and atoms                              |
| `ISS-208` | #114  | Backlog (blocked)             | Shares `store.config.ts` with the F-C03 free-shipping fix                             |
| `ISS-210` | #115  | Ready (partially implemented) | Catalog, guide, and preflight shipped in Phase A; templates and dry-run review remain |

### The tracker itself was wrong in three ways

`scripts/sync-issue-state.ts` is the tool that is supposed to catch exactly this
drift, and it had three defects that let it through:

1. **The `GitHub` regex accepted only a bare `#<n>`.** `ISS-213` wrote
   `[#125](https://…)` and parsed as "no issue linked" — reported `UNTRACKED`
   while naming its issue on line 6.
2. **The `Status` regex required the colon outside the bold.** `DB-001` wrote
   `- **Status:** Done` and was read as `(missing)`, i.e. open work forever.
3. **`--apply` proposed a close for every `Done` spec regardless of remote
   state**, so the seven issues it had already closed came back as `FAILED #n`
   lines on the next run — a write failure reported for a non-problem, which is
   how an operator learns to ignore the word FAILED.

All three are fixed, with regression tests, in the same change that flips these
specs. A fourth gap surfaced while fixing them: a **Done spec with no issue link**
was skipped silently, which is how `ISS-170` shipped and still said `Ready`. It is
now reported by id.

### Gate reality check

`catalog:check`, `theme:check`, and `evidence:check` all pass locally but **none
of them run in `ci.yml` or `scripts/verify.sh`** — Gate 7 covers evidence hygiene
only. Until `ISS-207` lands, catalog freshness is a local habit, not a gate, and a
hand-edited `COMPONENT-CATALOG.md` would merge. Do not cite CI green as proof the
catalog is current.

The same is true of `format:check`, which is red on 386 files and has never run
anywhere — filed as **`ISS-214`**. It matters here because the four paths a blind
reformat breaks include `COMPONENT-CATALOG.md` and `src/themes/generated/themes.css`;
a fix must exclude them, not regenerate around them.

---

## 15. Implementation addendum — 2026-12-07 (ISS-204 / Stream C)

> Renumbered from a second `## 14.` on 2026-12-08; two sections shared one number, so a citation had
> to name a line rather than a section. The text below is unchanged.

This addendum resolves the storefront findings without rewriting the baseline evidence in DS-M02/DS-M03.

- All ten existing commerce screen keys now have a built-in default composition in
  `src/components/surfaces/commerce-screen-defaults.tsx`; route-authored content and screen-pack overrides
  remain intact. The Landing and Catalog pack overrides remain distinct from the built-in defaults.
- `PromoBar` and `CartDrawer` are registered typed slots rendered by `<StoreSlot>` in the localized root
  layout. The layout retains global chrome, statutory identity, consent, and overlays; `StorefrontTemplate`
  remains a page-content surface. `tests/unit/storefront-slot-usage.test.ts` checks slot use or reservation.
- The PDP client controller now delegates gallery, buy-box, details, and booking presentation to separate
  components. The server remains authoritative for option validation and pricing.
- The Stream C review follow-up adds a native modal dialog for the cart drawer, localized gallery/error
  names, explicit-null state handling, and full-width checkout form layout when no summary is supplied.
- Documentation now reflects root-level density inheritance from `<html data-density>`; surfaces do not
  take a competing density prop or invent route states.
- Component manifest metadata and generated catalog are intentionally left for the designated integration
  owner. Update them and regenerate the catalog once metadata from all streams is integrated.
- Local verification on the refreshed branch: typecheck, lint, all unit tests, `theme:check`, and
  `catalog:check` pass. The PR's hosted Playwright E2E gate is under investigation; no full verification
  or visual spot-check completion is claimed here.

---

## 16. Component catalog integration addendum — 2026-12-08

This addendum supersedes the earlier **Gate reality check** only for the catalog-freshness check in
`scripts/verify.sh`. The earlier statement was accurate when recorded: at that point, `catalog:check`
was not wired into a verification script. The wider ISS-207/#113 governance work remains open.

### Manifest and catalog reconciliation

- The initial inventory audit reproduced the baseline: 77 `.tsx` files under `src/components`, 74
  built entries across 71 unique files, six uncovered files, and six planned names.
- After the upstream ISS-213 session-controls addition and the later state components, the manifest
  has 84 built entries covering all 81 component files: 21 atoms, 21 molecules, 32 organisms, and 10
  surfaces. The six files uncovered by the initial audit—`PdpBuyBox`, `PdpDetails`, `PdpBooking`,
  `SettingsForm`, `SurfaceStateBoundary`, and `CommerceScreenDefault`—are recorded, as is
  `RevokeSessionsForm`.
  The unit contract compares source and manifest path sets without pinning inventory totals.
- The catalog summary is derived from the manifest. It reports five planned-catalog notes (four
  standalone build candidates and one inline-only `SearchField` note), 16 migration-pending entries,
  two utility-only entries, three composition-only wrappers, and 63 entries with token arrays.
- `FormField` was removed from the planned list because the built `Field` atom owns the label/control/
  hint/error composition. `SearchField` remains only as the inline implementation in `AdminFilterBar`;
  its catalog note is explicitly not a standalone build request.
- `ProductDetailClient` is now a stable client controller, not an unsplit presentation shell;
  its `gap-12` is recorded as `space-12`. The upstream `RevokeSessionsForm` records `space-2` for
  `mt-2`. `PromoBar` and `CartDrawer` are documented as locale-layout `StoreSlot` regions.
- The compact-status-pill dry run chooses stable `AdminStatusBadge` (an atom wrapping `Badge`) for an
  admin order status. It does not add a `StatusPill` or any new component.

### Gate and coordination status

- `npm run catalog:check` is Gate 2b in `scripts/verify.sh` and an explicit Gate 2c step in
  `.github/workflows/ci.yml`. Comments name ISS-207/#113 as the owner of the broader gate program.
  This satisfies the catalog-freshness slice of ISS-207 AC-05 and supports ISS-210 AC-02; ISS-207's
  broader palette, raw-element, slot, size, warn/error, and migration-evidence criteria remain open.
- Shared issue/PR templates now point to the design-system spec, generated catalog, and contributor
  guide and carry an ISS-206/#112 coordination note. `COMPONENT_BUILD_PROMPT.md` points to the guide;
  §4.1 of `DESIGN-SYSTEM_SPEC.md`, the guide, and the prompt now agree on existing-domain/surface
  placement rather than mirrored `patterns/` or `blocks/` directories. This is a shared-file handoff,
  not a claim that ISS-206's unrelated prompt/docs acceptance criteria are complete.
- `README.md` and `AGENTS.md` were checked for their design-system guide/catalog references. This
  handoff made no edits to either file; their current-main content was preserved without an ISS-210
  rewrite.
- ISS-210/#115 has the command-level and hosted evidence below. PR #143 merged and #115 is closed.

### Verification evidence

| Command                                                                                                          | Result                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm ci`                                                                                                         | PASS                                                                                                                                                                                    |
| Baseline `npm run test` before edits                                                                             | PASS — 89 files, 1,211 tests                                                                                                                                                            |
| `npm run catalog:build`                                                                                          | PASS — regenerated `docs/specs/COMPONENT-CATALOG.md`                                                                                                                                    |
| `npm run catalog:check`                                                                                          | PASS — `[catalog] OK`                                                                                                                                                                   |
| Unit contract: CI Gate 2c wiring                                                                                 | PASS — the test asserts that the workflow invokes `npm run catalog:check`; this is a wiring assertion, not CI execution                                                                 |
| Hosted verification run [47979361420](https://github.com/jtanori/com/actions/runs/47979361420), commit `e55589a` | PASS — Gate 2c plus static, unit, integration, build, Playwright E2E, themed E2E, dependency audit, schema drift, migration, secret-scan, and issue-linkage checks; CodeRabbit approved |
| `npx vitest run tests/unit/component-catalog.test.ts`                                                            | PASS — 1 file, 9 tests                                                                                                                                                                  |
| `npm run test` after sync to `origin/main` at `6c67d45`                                                          | PASS — 92 files, 1,224 tests                                                                                                                                                            |
| `npm run test:integration` before sync to `origin/main` at `6c67d45`                                             | PASS — 46 files, 215 tests using a fresh embedded PostgreSQL 19 database, S3rver, and an HTTP-only Mailpit stub                                                                         |
| `npm run build` before sync to `origin/main` at `6c67d45`                                                        | PASS — Next.js production build                                                                                                                                                         |
| `npm run typecheck`                                                                                              | PASS                                                                                                                                                                                    |
| `npm run lint`                                                                                                   | PASS — no ESLint warnings or errors                                                                                                                                                     |
| After merging `origin/main` at `0281c42`, `npm run test`                                                         | PASS — 93 files, 1,271 tests                                                                                                                                                            |
| After merging `origin/main` at `0281c42`, `npm run test:integration`                                             | PASS — 48 files, 242 tests using local PostgreSQL 19 and S3rver sandbox services; not CI-parity evidence                                                                                |
| After merging `origin/main` at `0281c42`, `npm run build`                                                        | PASS — Next.js production build                                                                                                                                                         |
| After merging `origin/main` at `0281c42`, `npm run typecheck`, `npm run lint`, and `npm run catalog:check`       | PASS                                                                                                                                                                                    |
| `bash -n scripts/verify.sh`                                                                                      | PASS                                                                                                                                                                                    |
| `git diff --check`                                                                                               | PASS                                                                                                                                                                                    |
| `rg -n 'DESIGN-SYSTEM-CONTRIBUTING                                                                               | COMPONENT-CATALOG' README.md AGENTS.md`                                                                                                                                                 | PASS — refs present; no ISS-210 edits to either file |
| `rg -n 'DESIGN-SYSTEM_SPEC                                                                                       | COMPONENT-CATALOG                                                                                                                                                                       | DESIGN-SYSTEM-CONTRIBUTING                           | catalog:build | catalog:check | Closest entry' AGENTS.md docs/agent-workflow/WORKFLOW.md docs/agent-workflow/ISSUE-STANDARD.md .github/PULL_REQUEST_TEMPLATE.md .github/ISSUE_TEMPLATE/*.md` | PASS — references found across guidance and templates |

The full `bash scripts/verify.sh` sequence was not run. Local integration runs used sandbox
fallbacks (PostgreSQL 19 rather than CI's PostgreSQL 16 and S3rver rather than MinIO; the earlier
run also used an HTTP-only Mailpit stub); they are not CI-parity evidence. No local browser-suite or
visual spot-check result is claimed here. The pre-existing React warnings seen during the unit suite
(`invalid` non-boolean DOM attribute and a submit-only `formAction`) did not fail tests.

---

## 17. ISS-213 users-page session controls

The admin users page composes a catalogued `RevokeSessionsForm` with localized
confirmation for per-user and global session revocation. Authorization and audit
remain server-owned; this adds no theme slot or new surface contract. Global
revocation deletes existing sessions, not sign-ins already in progress. Containment
linearization for already-authorized revocation actions landed in #149 / ADR-038; the
separate sign-in issuance race remains.

## PR #141 follow-up: admin list state ownership

Admin tables retain route-owned pagination/footer and frozen surface contracts.
Retry now refreshes server data before resetting the error boundary in a transition.
Products/orders/customers no longer inherit list loading into detail routes; customer
existence resolves before history streams. Focused production browser verification
passes six tests covering paging, client loading, generic errors, transient recovery,
missing-detail HTTP 404 and existing-detail HTTP 200. This is focused evidence, not
a substitute for full release verification. Deep-offset cost is now measured and bounded at
40,000 pages with the browse indexes (#144 / ADR-039).

PR #141 final review: Users capability denial moved before the list boundary and
route loading removed. Isolated production-browser negative control returned 200;
corrected build returns 307 to admin for a collaborator. No surface API changed.

The same pre-stream capability rule applies to products, orders, customers,
inventory, jobs, newsletter, deliverables, sessions, contact and LLM costs. Their
route guard resolves before the page-local loading boundary; segment loading
must not wrap denial. Preserve existing redirect destinations (inventory: login;
other capability denials: admin), data queries, scoped pagination and frozen props.

## 18. Implementation addendum — 2026-12-08 (ISS-206 prompts and docs rewrite)

This addendum closes `DS-L01` and the documentation half of `DS-L02` by rewriting the six prompts and
the documents that described a contract the code does not have. Nothing here re-opens the baseline
evidence in §3–§11; where a claim was aspirational it is now labelled aspirational, not deleted.

### What changed

| Document                                              | Before                                                                                                                                                                                                                                               | After                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/prompts/*` (6 files)                            | No shared preamble; `THEME_EXTRACTION` asked for `secondary`/`background`/`surface` tokens and a `ThemePackV1` with `schemaVersion`/`compatibility`; `THEME_IMPORT` was 12 lines with no token/contrast/CSS rule; no component-build or audit prompt | All six open with one shared preamble (spec + catalog + tokens-only + honest ISS-204 status + invariants + evidence rules); pack shape is the shipped `src/themes/pack-loader.ts` one; import/registration/CSS/contrast/verification steps match the scripts; `COMPONENT_BUILD` and `DESIGN_SYSTEM_AUDIT` exist |
| `docs/specs/THEMING_SPEC.md`                          | Taught inline `style={{ var(--…) }}`; described a flat `ThemePreset`; claimed slot/screen completeness                                                                                                                                               | Rewritten: shipped `ThemePreset` shape, component-colour-tokens-are-aliases rule, utility names that exist, runtime/activation facts, §1.1 shipped-status table, §5.2 honest screen status                                                                                                                      |
| `docs/specs/DESIGN-SYSTEM_SPEC.md`                    | §6.1 described an unimplemented `ThemePackV1`; §8.1 presented a non-existent gate as current; §8.2 cited missing tests                                                                                                                               | §6.1 separates the shipped interface from the aspirational one and says so; §8.1 is labelled the ISS-207 target; §8.2 lists what exists vs. what does not; §3.7 states 33 pairs; §5.4/§5.5 state `PortalSlotName` is future and `stateContent` is unused                                                        |
| `README.md`                                           | Claimed every storefront screen plus portal surfaces, only the 2-step pipeline, WCAG conformance                                                                                                                                                     | Per-layer counts that are true (14 slots, 10 contracts, 2 pack overrides), explicit ISS-204/205/207 status block, non-conformance statement, six prompts + catalog/guide/audit indexed                                                                                                                          |
| `docs/adr/README.md`, `ADR-016`, `ADR-030`, `ADR-034` | ADR-016 still taught `globals.css` editing; ADR-034 §6 described a gate as if wired                                                                                                                                                                  | ADR-016 amended in place; ADR-034 status/gate text states what exists; ADR-030 and `AGENTS.md` name the guide and six prompts in the Doc-Touch row                                                                                                                                                              |
| `docs/planning/AUDIT-PROCEDURE.md`                    | "the five audits" with no note on what the fifth is; an orphan table row                                                                                                                                                                             | §7 states the design-system audit is the fifth document and names the four behavioural ones; table repaired                                                                                                                                                                                                     |
| `docs/guides/*`                                       | `INTEGRATION_GUIDE` taught a removed `allowRuntimeThemePreview` flag; `CONTRIBUTING` pointed at `patterns/`/`blocks/` that do not exist and at `PortalSlotName`                                                                                      | Both corrected; both link the runnable prompts                                                                                                                                                                                                                                                                  |

### Checks

`grep -l "DESIGN-SYSTEM_SPEC" docs/prompts/*.md` and `grep -l "COMPONENT-CATALOG" docs/prompts/*.md`
each return all six files. `grep -rn "four audits" docs/planning/AUDIT-PROCEDURE.md` returns nothing.
The issue's overclaim grep returns only the ISS-206 spec itself (which defines the pattern) and this
addendum's quotation of the old wording; no shipped document makes the claim any more. `npm run test`,
`npx tsc --noEmit`, `npm run lint`, `npm run catalog:check` and `npm run theme:check` pass on this branch,
and the branch's `Full System Verification` job (typecheck, lint, settings audit, unit, live integration,
build, Playwright, evidence hygiene, themed E2E) passed on run 47978896112 after merging `main` at
`0281c42`. That merge is also where this section became §17: `main` had landed an untitled addendum,
which is why the audit prompt now says to read the next unused number.

### Still open, recorded rather than fixed

1. **`scripts/audit/design-system.ts` does not exist.** The catalog-freshness slice is wired as Gate 2b
   in `verify.sh` and Gate 2c in CI; the broader palette/raw-element/slot/contrast/size and warn→error
   gates remain ISS-207/#113 work. The spec and ADR-034 say so instead of implying green.
2. **Unknown pack ids are silent.** `activateThemePacks()` ignores a `THEME_PACKS` name that is not in
   `BUNDLED_THEME_PACKS`; there is no "default + warning" path as the spec's §6.3 once claimed, and the
   documentation no longer promises one.
3. **Manifest coverage is now complete** for the six previously-unrecorded components, including
   `commerce-screen-defaults.tsx` and `surface-state.tsx`; the catalog contract test enforces the
   source/manifest path sets.
4. **`tests/integration/surfaces/*` and `tests/e2e/theme-matrix.spec.ts` are still absent**;
   `tests/unit/component-catalog.test.ts` now exists and is wired into the unit suite. §8.2 lists the
   remaining gaps as planned, and the prompts tell agents not to cite them.
5. **The editorial-reference screens pack formats money with `toFixed`**, against the integer-minor-units
   rule. It is sample code; the STEP_1 prompt explicitly tells agents not to copy it. Fixing it is a
   pack change, not a docs change.
6. **`PROCESS-INTEGRATION.md` §12**, cited by the ISS-206 acceptance criterion, does not exist in the
   repository or its history. The Verification block of the issue is what was run; the dry-run review
   below records the dangling reference instead of inventing the file.
7. **`format:check` is still red repo-wide** (`ISS-214`); the files touched here were not reformatted
   wholesale, and `COMPONENT-CATALOG.md` / `themes.css` remain generated.
8. **`Badge`'s docstring advertises `asChild`** (`src/components/ui/badge.tsx:13`) but `BadgeProps` has
   no such prop. An agent following the build/step prompts reads the docstring before composing and
   could assume a polymorphism the atom does not have. The prompts say to copy `clone-slot.ts` rather
   than re-invent it, which limits the blast radius; correcting the docstring or adding the prop is an
   ISS-201/ISS-210 component change, not a documentation rewrite.
9. **`Separator` has no assertion for className-merge / `...rest` forwarding.** `display.test.tsx`
   covers decorative/semantic/vertical behaviour; the prompt's full test list is not yet met for that
   atom.
10. **About/Contact/FAQ cannot be overridden without losing their body.** The page content reaches
    `<CommerceScreen>` only as `fallback`, which a registered override replaces; `toInstitutionalScreenProps`
    never fills `contentHtml`/`children`. The prompts now say so and forbid registering those overrides.
    Surface-state wiring and the missing content props remain ISS-204 scope — this is a contract gap,
    not a documentation one.
11. **A screen-pack `tokens.ts` registers nothing.** `CommerceScreensPack` has no token channel, so the
    STEP_1/STEP_2 prompts now require the theme-import workflow for the matching preset. Worth knowing
    before the next pack is attempted.
12. **`OrderConfirmationScreen` cannot be overridden without removing downloads.**
    `OrderConfirmationScreenProps` carries no deliverable ids, but the order route renders
    `DeliverableDownloadButton` per visible deliverable (with the ISS-157 fallback badge) in its
    `fallback`. The prompts forbid that override until the contract grows a deliverables field (ISS-204).
13. **`cyber-modern` uses `#047857` in light and `#10b981` in dark for `brandPrimary`.** Not a bug — the
    dark set is intentionally brighter — but it is the kind of pair a reader assumes is a typo, so
    THEMING_SPEC now states both explicitly.

### Dry-run review of the component-build prompt

`reports/ISS-206-DRY-RUN-REVIEW.md` walks the rewritten `COMPONENT_BUILD_PROMPT.md` against a trivial
atom (a divider). Result: the preflight finds the existing `Separator` before any file is written, the
API/utility/test rules match shipped atoms, and every utility named in the six prompts and both specs
resolves in `tailwind.config.ts` (103 candidates checked, 0 invented). Recorded gaps: `Separator` has no
override-ordering assertion, and `commerce-screen-defaults.tsx` / `surface-state.tsx` still lack manifest
entries (ISS-210's integration owner). Neither was patched here — both are component work, not docs.

## 19. ISS-203 admin surface closeout — 2026-12-08

The admin/account/auth surface remediation described in §3 and the ISS-203 row
in §6 is now integrated on `main` through PRs #134, #138 and #141. The surface
contract is recorded in `docs/specs/ADMIN_SPEC.md` and `DESIGN-SYSTEM_SPEC.md`:
one prop-driven `AdminShell`, route-owned states and pagination, and a root-scoped
`data-density` controlled by `DensitySwitch`. The exact page-depth bound and
measured browse indexes are in ADR-039 / PR #151; they replace the earlier
unbounded-offset concern.

Current local verification scans 69 admin/account/auth-supporting TSX files and
finds zero palette utilities; all 25 admin `page.tsx` files are within 250 lines.
The 24 screen pages use `AdminTemplate`; `/admin/bookings` is a redirect-only
alias. The product-create and setup wrappers have focused unit assertions. The
`admin-contract` and `palette-gate` suites pass. A new browser regression in
`tests/e2e/admin.spec.ts` now clicks Compact and asserts the root attribute,
cookie and persisted state after reload, rather than inferring switch behavior
only from server-rendered theme cookies. Per-gate counts, environment fidelity
limits and PR #154 CI evidence are in
[`ISS-203-CLOSEOUT-REVIEW.md`](./ISS-203-CLOSEOUT-REVIEW.md). This addendum does
not mark GitHub issue #109 Done; the issue remains open for owner closeout review.

## 19. Token expansion II addendum — 2026-12-09

The §3.3 families are present in `src/themes/types.ts`/`presets.ts`, generated into
`themes.css`, mapped in `tailwind.config.ts`, and covered by
`tests/unit/design-tokens.test.ts`: typography (12 sizes + leadings, weights, tracking), spacing
(primitive + semantic), shape, elevation, motion, layout/z-index, component geometry, and
comfortable/compact density.

This pass closes the safe remaining migration:

- all eight `text-[10px]` / `text-[11px]` arbitrary values in component code were replaced with the
  `text-3xs` / `text-2xs` token utilities (0 arbitrary text values remain);
- all `max-w-7xl` containers were replaced with `max-w-page`; both resolve to the same 80rem value;
- reduced-motion and density contracts were already covered by the token tests.

**Owner-accepted exception (2026-12-09):** four responsive `px-4 sm:px-6 lg:px-8` storefront gutters
remain. The current `space-page-x` token is 1rem, so replacing them would change the visual layout; a
breakpoint-specific gutter token is future work. ISS-204 has landed; the broader static gate work
remains ISS-207.

## 20. Config boundary and free-shipping policy addendum — 2026-12-09

`store.config.ts` is now a compatibility aggregate over focused modules:
`brand.ts`, `policy.ts`, `features.ts`, `navigation.ts`, and `theme.ts`.

The DS-L03 / F-C03 free-shipping gap is closed at the policy layer:
`src/config/policy.ts` owns the $100 threshold and $5 standard rate; the promo
copy interpolates that threshold, the cart drawer uses the same progress helper,
and checkout computes shipping from the cart subtotal before creating an order.
Tax remains a separate server-side checkout constant and is not a client input.

## 21. ISS-204 storefront default/slot closeout — 2026-12-09

This addendum resolves the remaining ISS-204 contract gaps recorded in §15 and supersedes the stale
ISS-204 items 4, 10, and 12 in §18. It does not rewrite the original DS-M02/DS-M03 baseline evidence.

- All ten `CommerceScreen` keys have built-in default surfaces. `CommerceScreen` now forwards the
  route fallback to registered overrides as `children` (unless the route supplied explicit children),
  so About/Contact/FAQ bodies and order-confirmation download actions are no longer lost on override.
- `InstitutionalPageScreenProps.children` is populated by its prop builder.
  `OrderConfirmationScreenProps.deliverables` carries public metadata while the authorized download
  controls remain in route-authored `children`.
- `SurfaceStateBoundary` retains a stable `data-surface` marker in every state. Catalog loading and
  empty results are wired through `StorefrontTemplate`; all ten defaults and state forwarding are
  covered by `tests/integration/surfaces/storefront-contract.test.tsx`.
- The PDP controller delegates to `PdpMediaGallery`, `PdpBuyBox`, `PdpDetails`, and `PdpBooking`, with
  regression coverage in `tests/unit/pdp-split.test.tsx`.
- Catalog and PDP route data loaders were extracted so every localized `page.tsx` is within 250 lines
  (largest: 245). The integration surface suite enforces the budget.
- All 14 declared slots have runtime `<StoreSlot>` usages. The usage gate now strips comments so
  documentation cannot satisfy a runtime requirement.

Local evidence: 97 unit files / 1,354 tests, 51 integration files / 286 tests, production build, 66
Playwright tests plus the themed override test, typecheck, lint, catalog freshness, and theme CSS
freshness all pass. The sandbox uses PostgreSQL 19, s3rver, an HTTP Mailpit stub, and npm-distributed
Chromium rather than CI's exact service/browser versions; those limits and the transient first E2E
failure are recorded in [`reports/ISS-204-VERIFICATION.md`](../../reports/ISS-204-VERIFICATION.md).

The aggregate `. /tmp/ci-env.sh && LD_LIBRARY_PATH=/tmp/libs/lib npm run verify` command also completed
with exit 0; all eight gates passed. The generated report is `reports/FINAL_RELEASE_REPORT.md`.
Hosted CI run [48218117457](https://github.com/jtanori/com/actions/runs/48218117457) for PR
[#157](https://github.com/jtanori/com/pull/157) passed the full system verification and all other
required checks.

## 21. ISS-207 static governance gate addendum — 2026-12-09

`scripts/audit/design-system.ts` now audits component/route sources for palette classes, raw
interactive elements in routes, `dark:`, themeable inline styles, and the 250/400-line surface budget.
`scripts/verify.sh` runs it as Gate 2c with `--error`, followed by `theme:check`; catalog freshness
remains Gate 2b. Token completeness/contrast, manifest/catalog, and slot usage stay with their
existing unit tests/gates.

The current migration debt is recorded in
`scripts/audit/design-system-allowlist.json` (58 entries: 27 palette files, 26 route files with raw
controls, 3 inline-style files, 2 over-250-line surfaces), count-bounded and dated through
2027-03-31. New violations fail the gate; growth past an allowed count also fails. `--warn` emits the
same report without failing, and a deliberately broken fixture is covered by
`tests/unit/design-system-gate.test.ts`.

## 19. Implementation addendum — 2026-12-10 (ISS-213/ISS-215)

`AdminNavigation` (with its inline icon set) and `CatalogImportWizard` are
registered in the manifest and generated catalog. The wizard adds one dated
`raw-element` allowlist entry for its native file input (max 1) because no
generic file-dropzone atom exists yet. The audit runs in `error` mode with
`newErrors=0`; the remaining palette/raw-element debt is the previously
allowlisted surfaces, not these additions.
