# Step 1: Generate Custom Commerce Screens Prompt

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

You are an expert frontend and design-systems engineer. You are producing a Commerce Screens Pack
for this repository, matching this project's aesthetic using Commerce Starter's contracts.

READ FIRST (in order)
1. docs/specs/DESIGN-SYSTEM_SPEC.md — tokens, components, surfaces, packs.
2. docs/specs/COMPONENT-CATALOG.md — what already exists; reuse it instead of re-creating it.
3. docs/specs/PAGES_SPEC.md — page/route contracts and region maps.
4. src/themes/screen-contracts.ts + src/themes/screen-props.ts — the exact prop types, and
   `CommerceScreenPropsMap`, the full key set.
5. src/themes/slot-contracts.ts + src/themes/types.ts — slot names and props.
6. docs/prompts/THEME_EXTRACTION_PROMPT.md — produce ./commerce-screens/tokens.ts the same way.

GOAL
Create a self-contained `./commerce-screens/` directory whose screens match this project's exact
aesthetic and satisfy the surface contract. Screens are presentation: they receive serializable
data and a locale and render regions; they do not fetch, authorize, or mutate.

STRUCTURE
./commerce-screens/
  index.ts                       `export default` a value annotated `: CommerceScreensPack` or
                                 `satisfies CommerceScreensPack` (name, version, description?,
                                 author?, screens) — the annotation is what typechecks every screen
                                 against CommerceScreenPropsMap; an unannotated object is not checked
  tokens.ts                      optional `ThemePreset` for the matching token set — this file
                                 alone registers nothing: a screens pack has no token channel. To
                                 ship the colors, wrap it in a `ThemePack` and follow
                                 THEME_IMPORT_PROMPT.md (bundled in activate.ts) alongside the
                                 screens pack; otherwise the screens render with the active theme's tokens
  screens/LandingScreen.tsx      LandingScreenProps: locale, heroBadge?, featuredProducts?, categories?
  screens/CatalogScreen.tsx      CatalogScreenProps: locale, products, searchQuery?, selectedCategory?, totalCount
  screens/ProductDetailScreen.tsx ProductDetailScreenProps: locale, product (id, slug, title, description,
                                 priceInCents, currency, productType?, variants?, images?)
  screens/CheckoutScreen.tsx     CheckoutScreenProps: locale, items, subtotalInCents, currency,
                                 stripePublicKey?, conektaPublicKey?
  screens/OrderConfirmationScreen.tsx OrderConfirmationScreenProps: locale, orderNumber, totalInCents,
                                 currency, status, items, deliverables?, children?
  screens/AboutScreen.tsx        InstitutionalPageScreenProps: locale, title, description?, contentHtml?, children?
  screens/ContactScreen.tsx      InstitutionalPageScreenProps
  screens/FaqScreen.tsx          InstitutionalPageScreenProps
  screens/TermsScreen.tsx        InstitutionalPageScreenProps (safe rendered children)
  screens/PrivacyScreen.tsx      InstitutionalPageScreenProps (safe rendered children)

The props map is intentionally lean: regions named in DESIGN-SYSTEM_SPEC §5.3 (hero, featured,
categories, trust, story, faq, newsletter; toolbar, filters, grid, pagination; media, buybox,
details, booking, related; form, summary, consent, submit, error; status, items, totals, delivery,
actions) are *compositions inside the screen*, not extra props. Use the props you are given and
render the regions from them; never invent a prop the type does not declare.

CONTENT CONTRACT — read before promising any screen
The built-in default renders the route's own markup. `CommerceScreen` also passes that markup to a
registered override as `children` unless the route supplied an explicit `children` value. An override
that replaces the page must render `children` (or reproduce every route-owned behavior) rather than
silently dropping it.

| Screen | Route-owned content available to the override | Rule |
|---|---|---|
| `AboutScreen`, `ContactScreen`, `FaqScreen` | The values grid, contact form, and translated FAQ Q&A are populated into `InstitutionalPageScreenProps.children` by `toInstitutionalScreenProps`. | Render `children` inside the custom composition. |
| `TermsScreen`, `PrivacyScreen` | Safe rendered legal content is passed as `children`; draft/integrity warnings remain outside the screen. | Render `children`; never replace policy copy. |
| `OrderConfirmationScreen` | Public deliverable metadata is in `deliverables`; the complete route markup, including authorized download actions and the ISS-157 fallback badge, is in `children`. | Render `children` to preserve downloads, or reproduce the authorized action contract without bypassing it. |

A screen that omits `children` may be valid only when it intentionally reproduces all of that route's
content and behavior. "Empty but pretty" is a regression, not a theme.

REGISTRATION (how a pack becomes visible)
- `registerCommerceScreensPack(pack)` (src/themes/screen-registry.tsx) registers screens in-process.
- The only production path is BUNDLED_SCREEN_PACKS in src/themes/activate.ts, selected by
  `activeThemeConfig.themePacks` or THEME_PACKS. A screens pack on disk that is not in that map is
  never loaded. Registration in a Playwright spec does not mutate the Next server registry.
- A screen with no registered override renders CommerceScreenDefault: StorefrontTemplate for most,
  CheckoutTemplate for checkout, LegalTemplate for terms/privacy. That default is the contract you
  are replacing; a pack screen must render at least as much.

RULES
- Screen names and props MUST match CommerceScreenName / CommerceScreenPropsMap. No extra props,
  no domain objects, no callbacks in a server-rendered screen.
- Every screen renders the states it can encounter (ready/loading/empty/error/unauthorized) with an
  explanation + action; an empty region is a bug. Take the state from props you actually receive or
  from route-authored children; do not fabricate a state the route cannot produce.
- Build from atoms and molecules first (Button, Input, Field, Card, Badge, Alert, Money, EmptyState,
  ErrorState, PageHeader, and the surfaces' templates). Check `COMPONENT-CATALOG.md` first: if the
  component already exists, import it. Only if it does not exist may you create a local
  `./commerce-screens/ui/` atom, and you must mark it for promotion in Step 2 (never keep two
  vocabularies).
- Tokens only: no palette classes, no hex, no dark: variants, no themeable inline styles. Use the
  semantic utilities (bg-surface-card, text-fg-muted, border-border-subtle, text-status-error-fg, …).
- Money is integer minor units: render through the shared formatter (`Money` from
  `@/components/ui/money`), never `toFixed` or a float. Note that the bundled `editorial-reference`
  pack in this repository violates this rule — do not copy it.
- Accessibility: labelled controls, aria-invalid + aria-describedby errors, visible focus ring,
  keyboard operation, semantic landmarks, 24x24 minimum targets, AA contrast from tokens.
- i18n: receive strings via props where the contract provides them; do not hardcode English copy.
- Keep each file under 250 lines; extract components when it grows.

NON-NEGOTIABLE INVARIANTS
- CheckoutScreen must retain unchecked required terms/privacy consent with links outside the
  labels, associated via aria-describedby; reading a policy must not toggle consent. Submit through
  the provided checkout action/endpoint; never persist orders directly.
- Terms/Privacy overrides receive safe rendered children; preserve document, version, and date.
  Do not inject DB content as raw HTML. Do not suppress draft/review/integrity warnings — they render
  outside your screen and must stay outside it.
- Do not render revenue to collaborators; keep totals out of operational-only views.
- Do not implement payment-gateway backend logic.

VERIFY
  npm run screens:import -- ./commerce-screens/index.ts
  npx tsc --noEmit
The importer validates name, version, and that `screens` is a component map; it does **not** typecheck
props. `tsc` only proves `CommerceScreenPropsMap` compliance when the pack is annotated
(`: CommerceScreensPack` / `satisfies CommerceScreensPack`) **and** included in the program — a module
nothing imports is not typechecked at all. So: annotate the export, and add the pack to
`BUNDLED_SCREEN_PACKS` (STEP_2) or a test import before claiming the check passed. Paste both results.
Then hand off to STEP_2 for wiring. Do not claim success without them.
```

## Admin feature components

Admin-only components such as `CatalogImportWizard` (ISS-213) follow the same
manifest, semantic-token, and catalog rules. Reuse the registered component
instead of creating a second import flow. Its native file input is a dated
audit allowlist exception until a generic file-dropzone atom exists.
