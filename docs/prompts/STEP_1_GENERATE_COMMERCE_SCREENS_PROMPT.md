# Step 1: Generate Custom Commerce Screens Prompt

~~~text
You are an expert frontend and design-systems engineer. You are producing a Commerce Screens Pack
for this repository, matching this project's aesthetic using Commerce Starter's contracts.

READ FIRST (in order)
1. docs/specs/DESIGN-SYSTEM_SPEC.md — tokens, components, surfaces, packs.
2. docs/specs/COMPONENT-CATALOG.md — what already exists; reuse it instead of re-creating it.
3. docs/specs/PAGES_SPEC.md — page/route contracts and region maps.
4. src/themes/screen-contracts.ts and src/themes/screen-props.ts — exact prop types.
5. src/themes/slot-contracts.ts and src/themes/types.ts — slot names and props.
6. docs/prompts/THEME_EXTRACTION_PROMPT.md — produce ./commerce-screens/tokens.ts the same way.

GOAL
Create a self-contained `./commerce-screens/` directory with customized screens and tokens that
match this project's exact aesthetic and satisfy the surface contract. Screens are presentation:
they receive serializable data and a locale and render regions; they do not fetch, authorize, or
mutate.

STRUCTURE
./commerce-screens/
  tokens.ts                      ThemePreset/ThemePackV1 matching the source project
  screens/LandingScreen.tsx      regions: hero, featured, categories, trust, story, faq, newsletter
  screens/CatalogScreen.tsx      regions: header, toolbar, filters, grid, pagination, empty
  screens/ProductDetailScreen.tsx regions: media, buybox, details, booking, related
  screens/CheckoutScreen.tsx     regions: form, summary, consent, submit, error
  screens/OrderConfirmationScreen.tsx regions: status, items, totals, delivery, actions
  screens/AboutScreen.tsx        InstitutionalPageScreenProps
  screens/ContactScreen.tsx      InstitutionalPageScreenProps
  screens/FaqScreen.tsx          InstitutionalPageScreenProps
  screens/TermsScreen.tsx        InstitutionalPageScreenProps (safe children)
  screens/PrivacyScreen.tsx      InstitutionalPageScreenProps (safe children)
  index.ts                       CommerceScreensPack: name, version, description, screens

RULES
- Screen names and props MUST match CommerceScreenName / CommerceScreenPropsMap. No extra props.
- Every surface renders ready/loading/empty/error/unauthorized states it can encounter. An empty
  region is a bug; render an explanation + action.
- Build from atoms/molecules first (Button, Input, Field, Card, Badge, Alert, Money, EmptyState,
  PageHeader). Check `COMPONENT-CATALOG.md` first: if the atom already exists in the repository,
  reuse/import it. Only if it does not exist may you create a local `./commerce-screens/ui/` atom,
  and you must mark it for promotion in Step 2 (never keep two vocabularies).
- Tokens only: no palette classes, no hex, no dark: variants, no themeable inline styles. Use the
  semantic utilities (bg-surface-card, text-fg-muted, border-border-subtle, …).
- Accessibility: labelled controls, aria-invalid + aria-describedby errors, visible focus ring,
  keyboard operation, semantic landmarks, 24x24 minimum targets, AA contrast.
- i18n: receive strings via props where the contract provides them; do not hardcode English copy.
- Money: integer minor units; format with the shared formatter; never floats/toFixed.
- Keep each file under 250 lines; extract components when it grows.

NON-NEGOTIABLE INVARIANTS
- CheckoutScreen must retain unchecked required terms/privacy consent with links outside the
  labels, associated via aria-describedby; reading a policy must not toggle consent. Submit through
  the provided checkout action/endpoint; never persist orders directly.
- Terms/Privacy overrides receive safe rendered children; preserve document, version, and date.
  Do not inject DB content as raw HTML. Do not suppress draft/review/integrity warnings.
- Do not render revenue to collaborators; keep totals out of operational-only views.
- Do not implement payment-gateway backend logic.

VERIFY
  npm run screens:import -- ./commerce-screens/index.ts
Then hand off to STEP_2 for wiring. Paste the command result. Do not claim success without it.
~~~
