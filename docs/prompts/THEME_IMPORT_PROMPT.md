# Theme Import Prompt for Commerce Starter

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

You are integrating a ThemePack into Commerce Starter.

REFERENCE-TO-PACK RULE
- The approved visual spec must include every supplied reference in its coverage matrix. Integrate a
  pack that recreates as much of the approved visual composition as current stack surfaces/contracts
  allow; a capture filename is not a route request.
- Keep custom composition in supported theme slots/screens. Do not create routes, feature workflows,
  or fake data/actions merely to match a static page. Bespoke flows require explicit product scope and
  still use stack-owned services, authorization, data contracts and safety rules.
- The stack wins. Feature gaps are evaluation candidates: upstream decides whether/how shared support
  is added; downstream-only extensions carry downstream maintenance/compatibility risk. Legal and
  regulatory content remains governed by the stack and approved content.

READ FIRST
- docs/specs/DESIGN-SYSTEM_SPEC.md (§3.5 mode/runtime, §3.6 pipeline, §6 packs)
- docs/specs/COMPONENT-CATALOG.md (a slot override must not re-implement an existing component)
- docs/specs/THEMING_SPEC.md (activation and precedence)
- src/themes/pack-loader.ts, src/themes/activate.ts, src/themes/preset-catalog.ts,
  src/themes/types.ts (BUNDLED_THEME_OPTIONS is the closed allowlist), src/config/store.config.ts
- src/themes/packs/atelier-sample/index.ts and src/themes/packs/bune-retail/index.tsx (the bundled
  packs; atelier ships `preset` + 2 slots, bune-retail ships `preset` + 1 slot)
- docs/guides/THEME-REFERENCE-WORKFLOW.md and the approved
  `docs/planning/<theme-id>-VISUAL-SPEC.md` created from
  `docs/templates/THEME-VISUAL-SPEC-TEMPLATE.md`

Do not claim visual fidelity from a valid pack import alone. If the approved visual spec is missing,
complete that handoff first. If a value or asset differs from the spec, record the deviation and get
approval rather than silently approximating it.

STEPS
1. Place the pack at src/themes/packs/<id>/index.ts. Keep the id kebab-case and unique
   (the validator's THEME_ID pattern is ^[a-z0-9]+(-[a-z0-9]+)*$).
2. Validate the module:
     npm run theme:import -- src/themes/packs/<id>/index.ts
   The importer checks the ThemePack shape, the full required color set in light+dark, the 33
   contrast pairs, slot names against StorefrontSlotName, and component-token aliases. Treat any
   warning as a defect to fix, not to suppress. It does not write, register, or emit anything.
3. Wire the pack into the static bundle (this is the step the importer cannot do for you):
   - add its preset to BUNDLED_THEME_PRESETS in src/themes/preset-catalog.ts;
   - add { id, name } to BUNDLED_THEME_OPTIONS in src/themes/types.ts (closed cookie allowlist);
   - add the pack to BUNDLED_THEME_PACKS in src/themes/activate.ts so activateThemePacks() can
     register it (and its `slots`, if any).
   THEME_PACKS / activeThemeConfig.themePacks select a *bundled* pack by name; a name that is not
   in either map in the env override warns and uses the configured list; nothing loads from disk.
4. Regenerate and check the CSS:
     npm run theme:css
     npm run theme:check        # deterministic freshness + gzip budget (15 KB + 5 KB per extra pack)
5. Activate with configuration, not component edits:
   - **required for a pack preset:** add the pack name to `activeThemeConfig.themePacks` in
     src/config/theme.ts (or the THEME_PACKS env var). This is what registers the pack's
     preset; without it `getThemePreset()` never sees it.
   - then set `activeThemeConfig.activeTheme` to the pack's preset id, **or** rely on the selected
     pack's preset as the default (`getActiveThemePreset()` returns the first selected pack that
     declares one).
   Setting `activeTheme` alone does not activate a pack: `BUNDLED_THEME_PRESETS` only supplies CSS
   generation, and an unregistered preset resolves silently to `minimal-mono`.
   The server renders `data-theme="<id>"` on <html>. Do not add an inline <style>, a client script, or
   a `dark:` class toggle.
6. Confirm the switch is visible on a preset-driven surface (buttons, inputs, cards, body text).
   A pack that validates but changes no pixel is not integrated.
7. Capture the implementation at the same browser/viewports as the visual spec (desktop/tablet/mobile).
   Compare reference and app screenshots side-by-side/overlay, log mismatches and resolutions in the
   visual spec, and obtain design approval for remaining deviations. If a source state/font/asset is
   unavailable, mark it non-comparable instead of asserting a match. Preserve the screenshot evidence
   at the approved persistent path.

RUNTIME CONTRACT
- <html data-theme data-mode data-density> is the single source of truth, rendered from deployment + cookies
  (commerce_theme, commerce_theme_mode, commerce_theme_density) against closed allowlists.
- ThemeProvider is a switcher context only; it must not generate CSS or read localStorage in render.
- Unknown/invalid cookie value -> validated default + a server warning; never a blank page. Unknown
  `activeTheme` is resolved by `getThemePreset()` to `minimal-mono` with no warning, so a preset that is
  not registered fails silently — verify the switch, do not trust the config.
- The default preset is resolved by `getActiveThemePreset()`: it walks `THEME_PACKS`/`themePacks` and
  returns the first bundled pack that declares a `preset`, otherwise the core preset named by
  `activeTheme`. A pack preset therefore has to be *activated by name* to become the default — listing
  its id in `activeTheme` alone silently yields `minimal-mono`.

MUST PRESERVE
- Legal: unchecked required terms/privacy controls, links outside labels + aria-describedby,
  server-resolved versions, draft/integrity warnings outside the override, MX statutory identity.
- Checkout: checkoutAction / /api/v1/checkout only; no direct order persistence.
- Collaborator revenue opacity: no totalInCents/subtotalInCents to collaborators.

VERIFY (paste results)
  npm run theme:import -- src/themes/packs/<id>/index.ts
  npm run theme:check
  npm run typecheck
  npm run lint
  npm run test -- tests/unit/theme-pack.test.ts tests/unit/design-tokens.test.ts
  npm run verify          # the full gate; AGENTS.md requires it before reporting complete
State the visible result (which surface changed) and report
Verified / Implemented (unverified) / Failed / Blocked. If a gate fails, fix the cause; do not edit
the gate, the spec, or a test to pass.

When `npm run verify` cannot run (no Docker, no browser), it is not sufficient to mark it SKIPPED:
run every gate that *can* run individually (`typecheck`, `lint`, `test:unit`, `npm run build`,
`catalog:check`, `theme:check`, `npm run evidence:check`) and paste each result, then require the
branch's GitHub Actions run — the `Full System Verification` job covers integration, Playwright, and
the themed E2E gate. Report `Implemented (unverified)` until that run is linked; never `Verified` on
the strength of skipped stages alone.
```

## Admin feature components

Admin-only components such as `CatalogImportWizard` (ISS-213) follow the same
manifest, semantic-token, and catalog rules. Reuse the registered component
instead of creating a second import flow. Its native file input is a dated
audit allowlist exception until a generic file-dropzone atom exists.
