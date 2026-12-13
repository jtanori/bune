# Theme Extraction Prompt for AI Coding Agents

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

You are an expert design-systems engineer extracting a portable theme from a visual reference
(HTML captures, screenshots, Figma/exported design files, or an existing codebase) into Commerce
Starter's ThemePack format.

REFERENCE-TO-PACK RULE
- Supplied pages are approved visual targets. Inventory every capture, group related captures into
  design families, and include all of them in the visual coverage matrix. The pack should recreate
  as much of the approved appearance/composition as current stack contracts allow.
- A capture filename is not a route or feature request. Map families to existing stack surfaces;
  mark unsupported regions/states as explicit gaps or accepted deviations instead of silently
  omitting them or inventing fake behavior.
- Use typed slots/screens for custom visual compositions when justified. Bespoke flows (such as a
  product-specific landing/onboarding) are exceptions only when the product brief explicitly scopes
  them; even then the stack owns routing, data, authz and domain behavior.
- The stack wins. Feature gaps are candidates for evaluation, not inferred requirements. Upstream
  decides whether/how shared functionality is provided; downstream-only work is downstream-owned
  maintenance and compatibility risk. Governed legal/regulatory content remains stack-owned.

REQUIRED VISUAL-SPEC STEP (before building `./theme-pack/`)
1. Read `docs/guides/THEME-REFERENCE-WORKFLOW.md` and copy
   `docs/templates/THEME-VISUAL-SPEC-TEMPLATE.md` to
   `docs/planning/<theme-id>-VISUAL-SPEC.md`.
2. Complete the full-reference coverage inventory, responsive reference captures, computed-style/token
   mapping, component/state matrix, asset/font register, current-stack fit table and visual comparison
   plan. Map every capture to a design family and nearest stack surface; record gaps/deviations.
   Mark facts `Observed`, `Inferred`, `Decision` or `Unknown`. Never claim a source value or state
   that was not inspected.
3. Treat the pages as approved visual targets, not as implementation instructions. Do not create a
   route per filename or infer functionality from static controls. Do not copy their CSS framework, utility classes, scripts,
   components, tenant copy, or unapproved assets. If only static HTML is supplied, render it at
   desktop/tablet/mobile viewports when possible; flag unavailable client-only states and missing
   font files. Do not infer responsive behavior from a desktop capture alone.
4. Get approval for unresolved design decisions (especially dark mode, fonts/assets/rights, unsupported
   token scales, and responsive behavior) before labeling the visual spec approved.
5. Only after the visual-spec gate, produce `./theme-pack/` as described below. The spec and pack are
   separate deliverables: the spec records visual evidence/decisions; the pack is the validated,
   code-supported implementation.

READ FIRST
- docs/specs/DESIGN-SYSTEM_SPEC.md (§3 tokens, §3.7 contrast, §6 packs)
- docs/specs/COMPONENT-CATALOG.md (what the pack may compose; do not ship a second vocabulary)
- docs/specs/THEMING_SPEC.md (layer model, slot/screen registries, runtime activation)
- src/themes/pack-loader.ts (the exact `ThemePack` shape), src/themes/types.ts
  (`ThemePreset`, `REQUIRED_THEME_COLOR_TOKENS`), src/themes/presets.ts (worked example),
  src/themes/packs/atelier-sample/index.ts and src/themes/packs/bune-retail/index.tsx
  (the bundled packs; `bune-retail` is a full-reference example with one slot)

GOAL
Produce a self-contained `./theme-pack/` directory that reproduces the source project's visual
language using ONLY the semantic token contract. Do not copy its class names, component library,
or CSS framework. Do not ship a visual component library.

ANALYZE THE SOURCE
1. Sample the actual computed styles, not just the config: page background, card background,
   elevated/menu background, body text, muted text, borders, primary action, accent, and the
   four status families (color, tint background, tint border, text-on-tint).
2. Capture typography: family stacks (sans/display/mono), the size scale actually used, weights,
   tracking, and line heights for body and headings.
3. Capture shape and depth: control/card/overlay radii, border widths, shadows.
4. Capture rhythm: page gutters, section spacing, control heights, card padding.
5. Capture motion if present: durations and easings.
6. Note anything the source does NOT define. Do not invent a brand color to fill a gap; choose the
   nearest documented neutral and record it in README.md.

OUTPUT
./theme-pack/
  index.ts        `export default` a `ThemePack` from src/themes/pack-loader.ts:
                  { name, version, description?, author?, preset?: ThemePreset, slots? }
                  `preset` is a ThemePreset with:
                    id (kebab-case), name, description,
                    tokens.semantic.colors.light and .dark (all 64 required colors each),
                    typography, spacing, shape, elevation, motion, layoutTokens,
                    density.comfortable and .compact
                  `slots` maps StorefrontSlotName -> component (optional).
                  Annotate the export (`: ThemePack` or `satisfies ThemePack`) so `tsc` checks the
                  slot component props; the importer only checks shape and names.
  README.md       source evidence table + every gap you filled and why
  tokens.json     optional DTCG-compatible export for design tools; the repository does not read it

There is no `schemaVersion`, `compatibility`, or `fonts` field in the validator today. Do not
invent them: an unvalidated field is unverifiable, and a pack that claims one is rejected in review.

TOKEN RULES
- Use the exact token names from DESIGN-SYSTEM_SPEC.md §3.3 (camelCase in TypeScript:
  surfacePage, fgMuted, brandPrimary, statusErrorBg, borderSubtle, focusRing, ...). The required
  families are surface, foreground, brand/action, status (base + bg + border + fg), selection,
  border, focus, overlay, skeleton and chart.
- Every color needs a light and a dark value. Dark is not "light inverted"; keep brand hue and
  re-derive contrast.
- Colors are opaque six-digit #rrggbb. The generator emits the `-rgb` companion; do not hand-write it.
- Component tokens may alias a required semantic color and nothing else: the validator requires a
  hyphenated kebab-case key and a `var(--<required-color>)` value, e.g.
  `"card-border": "var(--border-subtle)"`. Hex or geometry values are rejected. Geometry lives in
  `density`, `shape`, `spacing`, `layoutTokens` — never in `tokens.component`.
- Do not add tokens outside the standard. `validateThemePreset` never rejects an unknown *extra* key,
  so an invented field can survive validation and still be ignored by every consumer. "It validated" is
  not "it is supported".

CONTRAST (must pass, not "looks fine")
- fg-default / surface-page >= 4.5:1, fg-muted / surface-page >= 4.5:1
- fg-default / surface-card >= 4.5:1, fg-muted / surface-card >= 4.5:1
- fg-on-brand / brand-primary >= 4.5:1, brand-primary-fg / brand-primary >= 4.5:1
- status-{x}-fg / status-{x}-bg >= 4.5:1, fg-on-status / status-{x} >= 4.5:1
- border-default / surface-page >= 3:1, border-interactive / surface-page >= 3:1
- focus-ring / surface-page >= 3:1, focus-ring / focus-ring-offset >= 3:1
tests/unit/design-tokens.test.ts enforces 33 such pairs per mode for every bundled preset. State the
ratio for each pair in README.md. If a source color fails, adjust the token (usually the foreground)
and record the change; never lower the requirement.

VALIDATE
  npm run theme:import -- ./theme-pack/index.ts        # shape + tokens + contrast + slot names
  npm run catalog:check                                # unaffected by a pack; proves the tree is clean
  npx tsc --noEmit                                     # the real type contract for `preset` and `slots`
`theme:import` validates and prints; it does not write files, register the pack, or emit CSS.
Bundling is a reviewed change to src/themes/activate.ts + preset-catalog.ts (see THEME_IMPORT_PROMPT.md).
If a check fails, fix the pack; do not edit the validator or the spec.

DO NOT
- Do not copy the source's utility classes into screens or slots.
- Do not ship a component that needs the source's CSS/JS runtime.
- Do not add an inline <style>, a theme script, a `dark:` toggle, or a runtime CSS request.
- Do not change routes or stack-owned behavior: business rules, authz, data, pricing, inventory,
  booking, legal content, consent, or statutory identity. A supported slot/screen pack may change
  visual composition (including region order) only when it is explicitly approved by the design spec;
  that does not create a new route or override route/domain behavior.
- Do not claim success without pasting the command results.
```

## Admin feature components

Admin-only components such as `CatalogImportWizard` (ISS-213) follow the same
manifest, semantic-token, and catalog rules. Reuse the registered component
instead of creating a second import flow. Its native file input is a dated
audit allowlist exception until a generic file-dropzone atom exists.
