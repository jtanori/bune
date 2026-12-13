# Step 2: Integrate Commerce Screens with Commerce Starter Prompt

```text
SHARED PREAMBLE — read before anything else
1. This repository is Commerce Starter. The working rules are
   docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md; the contract is
   docs/specs/DESIGN-SYSTEM_SPEC.md §2–§5 (normative); the inventory of what already
   exists is docs/specs/COMPONENT-CATALOG.md (generated from src/components/ui/manifest.ts).
2. Tokens only: the 64 required semantic colors of §3.3 (light and dark), plus the type,
   space, shape, elevation, motion, layout, geometry and density families. No palette class,
   no hex, no dark: variant, no themeable style={{}}.
3. Search COMPONENT-CATALOG.md by role and synonym before creating anything. Reuse, extend,
   or state why nothing fits (§4.10). A new component ships with a manifest entry, a test,
   and a regenerated catalog in the same change.
4. Honest status: ISS-204's default-screen and slot work is implemented. All ten keys have
   built-in defaults, route-authored content is available to overrides as children, all 14 slots
   have runtime usages, and tests/integration/surfaces exists. Only LandingScreen and CatalogScreen
   have bundled pack overrides; that is pack coverage, not missing default implementations.
   tests/e2e/theme-token-contract.spec.ts, theme-override.spec.ts and theme-fallback.spec.ts
   cover the token/override/fallback paths, and scripts/audit/design-system.ts exists and runs in
   verify (ISS-207). A full surface × theme × mode × density matrix spec is not present.
5. Never change: unchecked required terms/privacy with policy links outside the labels and
   aria-describedby; checkoutAction / POST /api/v1/checkout as the only order path; MX
   statutory identity and draft/integrity warnings outside replaceable screens; collaborator
   revenue opacity; authz, validation, tests, types, lint, or CSP.
6. Evidence: paste the exact command and its real output. Report Verified / Implemented
   (unverified) / Failed / Blocked. `npm run verify` is the completion gate; if Docker or a
   browser is missing, run every gate that can run and require the branch's CI run — a stage
   you did not run is never a PASS.
7. Bune Lite: `bune-retail` is selected alone by default and pins the preset across localized
   routes, not mode or density. Use `THEME_PACKS=none` for the unpinned fallback. Keep the
   route's live hero and grid from one catalog snapshot, single-currency savings order and
   owned photo fallback. Keep savings off photos. No eligible offer does not mean an empty
   catalog: use neutral copy and an unfiltered link. Check inverse actions when pressed and
   focused, focus after consent Save, separate policy links and stacked phone signup/footer.
   No banner or carousel editor in Lite. See PAGES_SPEC §3.1.
   Keep local Montserrat URLs content-hashed by the build. Check rendered letters, digits and
   Spanish accents in both locales; loading a font file alone does not verify coverage.

You are an expert full-stack engineer integrating an existing `./commerce-screens/` pack into the
Commerce Starter monolith.

READ FIRST
- docs/specs/DESIGN-SYSTEM_SPEC.md (§4 components, §5 surfaces, §6 packs)
- docs/specs/COMPONENT-CATALOG.md (reconcile before you wire)
- src/themes/screen-registry.tsx, screen-contracts.ts, screen-props.ts, slot-registry.tsx,
  src/themes/activate.ts
- docs/specs/THEMING_SPEC.md (registration and precedence)

STEPS
1. Validate the pack:
     npm run screens:import -- ./commerce-screens/index.ts
   Fix every error. Warnings are defects; do not suppress them. Confirm `index.ts` exports a value
   annotated `: CommerceScreensPack` / `satisfies CommerceScreensPack` — that annotation is the only
   thing that typechecks each screen against `CommerceScreenPropsMap`, and a pack nothing imports is
   not typechecked at all.
   If the pack ships a `ThemePreset` in `tokens.ts`, a screens pack does not register it: follow
   THEME_IMPORT_PROMPT.md to bundle a `ThemePack` that carries the preset, and name both packs in
   `themePacks`/`THEME_PACKS` only on a deployment that permits that combination. Do not mix
   another pack into Bune Lite.
2. Register the pack through the static bundle — that is the only path the Next server uses.
   Registration inside a Playwright spec or a one-off script does NOT mutate the server registry:
     // src/themes/activate.ts
     const BUNDLED_SCREEN_PACKS = { "editorial-reference": …, "<your-id>": yourPack };
   then select it with `activeThemeConfig.themePacks` (src/config/theme.ts) or THEME_PACKS.
   An unknown env pack name warns and falls back to config. All ten storefront routes render through
   <CommerceScreen>, so a bundled pack is visible immediately; do not add a per-page import.
3. Reconcile components before wiring screens. For every local `./commerce-screens/ui/*` atom, search
   `docs/specs/COMPONENT-CATALOG.md`: if an equivalent exists, delete the local copy and use the
   repository atom; if the local one is genuinely better, extend/replace the repository atom through
   a reviewed change. Never ship two vocabularies. Add/update the manifest entry and regenerate the
   catalog (`npm run catalog:build`).
4. Replace page-local fallbacks only where the pack provides a screen; leave the rest working.
   Do not delete a fallback that other routes still use. The fallback argument is also what a
   registered screen *replaces*, so removing it without a registered screen leaves a blank page.
   **Keep the `fallback` prop on every route, even when the pack provides that screen.** It is the
   only thing that renders if the pack is deselected, a different pack without that screen is
   activated, or the registry is cleared in a test. Removing it makes a route blank under a config
   change.
   **About/Contact/FAQ/OrderConfirmation overrides must render `children`**: the resolver passes the
   route fallback to registered screens, and the institutional prop builder populates the body.
   OrderConfirmationScreen also receives public `deliverables` metadata; its `children` retain the
   authorized download actions and ISS-157 fallback badge. Dropping `children` silently removes page
   behavior and is not a valid integration.
5. If the pack needs a new region, add it as a real slot (closed union + typed props + default
   component + usage test), not as a direct render inside a page. There is no `PortalSlotName` type
   yet; adding one is a reviewed contract change (DESIGN-SYSTEM_SPEC §5.5).

RUNTIME
- Themes: <html data-theme data-mode data-density> from deployment + cookies; build-time CSS; no inline <style>,
  no theme script.
- Components consume semantic tokens only. No palette classes, hex, dark:, or themeable inline styles.

MUST PRESERVE (reject a pack that breaks these)
- Legal: LegalConsent or equivalent unchecked terms/privacy, links outside labels + aria-describedby,
  server-resolved versions/time, draft/integrity warnings outside the override, MX statutory identity.
- Checkout: checkoutAction / /api/v1/checkout only; never call order persistence directly; API still
  requires acceptTerms/acceptPrivacy.
- Auth/authz and data scope stay in routes/services; a screen must not fetch or authorize.
- Collaborator revenue opacity.

VERIFY (paste results)
  npm run screens:import -- ./commerce-screens/index.ts
  npm run theme:check
  npm run typecheck
  npm run lint
  npm run test -- tests/unit/screen-registry.test.ts tests/unit/commerce-screen-defaults.test.tsx
  npm run verify                  # the full gate; AGENTS.md requires it before reporting complete
Then state status explicitly as Verified / Implemented (unverified) / Failed / Blocked. There is no
automated check that a pack preserves the legal/checkout invariants — say what you inspected and
which test would have caught a regression.

When `npm run verify` cannot run (no Docker, no browser), run everything that can run
(`npm run build`, `npm run test:unit`, `catalog:check`, `theme:check`, `npm run evidence:check`) and
paste it, then require the branch's GitHub Actions `Full System Verification` run for integration and
Playwright. Report `Implemented (unverified)` until that run is linked; skipped stages alone are never
`Verified`. Do not weaken tests/types/lint to pass.
```

## Admin list integration constraint (ISS-203)

Keep authorization, filters, server query windows and pagination footers in routes.
AdminDataTable and AdminStateRegion are presentation-only frozen surfaces. Keep
list loading local; detail authorization/existence must precede streaming for HTTP
404 correctness. Recovery must refresh server data and reset the boundary, not
replay a failed payload. Preserve complete weekly editors and bounded previews.

Resolve Users capability denial before rendering the list Suspense subtree; do
not reintroduce route loading that changes its HTTP redirect into streamed 200.

The same pre-stream capability rule applies to products, orders, customers,
inventory, jobs, newsletter, deliverables, sessions, contact and LLM costs. Their
route guard resolves before the page-local loading boundary; segment loading
must not wrap denial. Preserve existing redirect destinations (inventory: login;
other capability denials: admin), data queries, scoped pagination and frozen props.

## Admin feature components

Admin-only components such as `CatalogImportWizard` (ISS-213) follow the same
manifest, semantic-token, and catalog rules. Reuse the registered component
instead of creating a second import flow. Its native file input is a dated
audit allowlist exception until a generic file-dropzone atom exists.
