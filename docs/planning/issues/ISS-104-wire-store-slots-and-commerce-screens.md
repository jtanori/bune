# ISS-104: Wire <StoreSlot> and <CommerceScreen> into storefront routes

- **Status**: Open
- **Epic**: `EPIC-010`
- **Priority**: P2 (Medium)
- **Labels**: `theming`, `storefront`, `extensibility`
- **Subsystem**: `src/themes/`, `src/app/[locale]/`, `src/components/`

## Problem & Audit Evidence
`src/themes/slot-registry.tsx` (`<StoreSlot>`) and `src/themes/screen-registry.tsx` (`<CommerceScreen>`) are implemented and unit-tested, and the CLI importers work, but zero storefront pages or components currently render `<StoreSlot>` or `<CommerceScreen>`. Registered overrides therefore have no effect on the rendered UI.

## Scope & Implementation Plan
1. Wrap the default storefront page views with `<CommerceScreen name="..." props={...} fallback={<DefaultPageView />} />`:
   - `src/app/[locale]/page.tsx` (`LandingScreen`)
   - `src/app/[locale]/catalog/page.tsx` (`CatalogScreen`)
   - `src/app/[locale]/products/[slug]/page.tsx` (`ProductDetailScreen`)
2. Wrap key replaceable storefront sections with `<StoreSlot name="..." props={...} fallback={...} />`:
   - `hero` slot in the landing page hero section
   - `product-card` slot in catalog/featured product cards
   - `navbar` / `footer` slots in `src/components/layout/`
3. Add a unit/integration render test and E2E check confirming that when a `ThemePack` or `CommerceScreensPack` is registered, the custom override renders in place of the fallback, and when none is registered, the default storefront renders unchanged.

## Acceptance Criteria
- [ ] Default storefront renders 100% identically when no custom pack is registered (all existing 7 E2E tests pass).
- [ ] Registering a slot override (e.g., `hero` or `product-card` from `atelierSampleThemePack`) replaces the corresponding section.
- [ ] Registering a screen override (e.g., `LandingScreen` from `editorialReferenceScreensPack`) replaces the corresponding screen.

## Verification
~~~bash
npm run typecheck
npm run test:unit
npm run test:e2e
~~~

## Audit & evidence — 2026-12-03 (tracker reconciliation)

Status corrected Open → **Verification** — same pattern as ISS-102: the scope landed (the
theme system with packs is on `main`: `src/themes/activate.ts`,
`src/themes/packs/atelier-sample/index.ts`, `src/themes/screens-packs/editorial-reference/index.ts`,
plus the slot/screen wiring in storefront routes), but the spec was never flipped and the
verification rows were never run:

- AC1 (default storefront renders 100% identically): the E2E theme suite exists but has
  **never executed in CI** — `test.skip` without `THEME_PACKS` (recorded in
  `docs/planning/VERIFICATION-DEBT.md`). Unresolved.
- AC2/AC3 (slot/screen overrides replace sections): `atelierSampleThemePack` +
  `editorialReferenceScreensPack` exist; override execution evidence is the same gated run.
- `theme-override` E2E spec needs `THEME_PACKS` set in a Gate 6 run (see VERIFICATION-DEBT).

**Closure path:** one CI run with `THEME_PACKS` set (or a local themed server) executing
`test:e2e:theme` + `test:e2e`; then flip Status → Done and close GitHub #5 (already closed —
sync the issue body only).
