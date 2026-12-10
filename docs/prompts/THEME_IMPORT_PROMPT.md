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

You are integrating a ThemePack into Commerce Starter.

READ FIRST
- docs/specs/DESIGN-SYSTEM_SPEC.md (§3.5 mode/runtime, §3.6 pipeline, §6 packs)
- docs/specs/COMPONENT-CATALOG.md (a slot override must not re-implement an existing component)
- docs/specs/THEMING_SPEC.md (activation and precedence)
- src/themes/pack-loader.ts, src/themes/activate.ts, src/themes/preset-catalog.ts,
  src/themes/types.ts (BUNDLED_THEME_OPTIONS is the closed allowlist), src/config/store.config.ts
- src/themes/packs/atelier-sample/index.ts (the only bundled pack; it ships `preset` + 2 slots)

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
   in the map is ignored, not loaded from disk.
4. Regenerate and check the CSS:
     npm run theme:css
     npm run theme:check        # deterministic freshness + gzip budget (15 KB + 5 KB per extra pack)
5. Activate with configuration, not component edits:
   - **required for a pack preset:** add the pack name to `activeThemeConfig.themePacks` in
     src/config/store.config.ts (or the THEME_PACKS env var). This is what registers the pack's
     preset; without it `getThemePreset()` never sees it.
   - then set `activeThemeConfig.activeTheme` to the pack's preset id, **or** rely on the selected
     pack's preset as the default (`getActiveThemePreset()` returns the first selected pack that
     declares one).
   Setting `activeTheme` alone does not activate a pack: `BUNDLED_THEME_PRESETS` only supplies CSS
   generation, and an unregistered preset resolves silently to `minimal-mono`.
   The server renders `data-theme="<id>"` on <html>. Do not add an inline <style>, a client script, or
   a `dark:` class toggle.
6. Confirm the switch is visible on a preset-driven surface (buttons, inputs, cards, body text).
   A pack that validates but changes no pixel is not integrated. Capture what you saw.

RUNTIME CONTRACT
- <html data-theme data-mode data-density> is the single source of truth, rendered from cookies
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
