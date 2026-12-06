# Theme Import Prompt for Commerce Starter

~~~text
You are integrating a ThemePack into Commerce Starter.

READ FIRST
- docs/specs/DESIGN-SYSTEM_SPEC.md (§3.5 mode/runtime, §3.6 pipeline, §6 packs)
- docs/specs/THEMING_SPEC.md (activation and precedence)
- src/themes/activate.ts, src/themes/pack-loader.ts, src/config/store.config.ts

STEPS
1. Place the pack at src/themes/packs/<id>/ (index.ts + tokens.ts). Keep the id kebab-case and unique.
2. Validate and register:
     npm run theme:import -- src/themes/packs/<id>/index.ts
   The importer must check schema, required tokens, light+dark completeness, contrast, slot/screen
   keys, and starter compatibility. Treat any warning as a defect to fix, not to suppress.
3. Regenerate CSS:
     npm run theme:css
     npm run theme:css -- --check     # must be clean
4. Activate without code changes:
   - Set `activeThemeConfig.activeTheme` to the pack id in src/config/store.config.ts, OR
   - add it to `activeThemeConfig.themePacks` / THEME_PACKS for multi-pack deployments.
   The server resolves the active pack and renders `data-theme="<id>"` on <html>. Do not add an
   inline <style>, a client script, or a `dark:` class toggle.
5. Confirm the switch is visible on a preset-driven surface (buttons, inputs, cards, body text).
   A pack that validates but changes no pixel is not integrated.

RUNTIME CONTRACT
- <html data-theme data-mode data-density> is the single source of truth, rendered from cookies.
- ThemeProvider is a switcher context only; it must not generate CSS or read localStorage in render.
- Unknown/invalid pack -> default theme + server warning; never a blank page.

MUST PRESERVE
- Legal: unchecked required terms/privacy controls, links outside labels + aria-describedby,
  server-resolved versions, draft/integrity warnings outside the override, MX statutory identity.
- Checkout: checkoutAction / /api/v1/checkout only; no direct order persistence.
- Collaborator revenue opacity: no totalInCents/subtotalInCents to collaborators.

VERIFY
  npm run theme:css -- --check
  npm run verify
Paste the results. If a gate fails, fix the cause. Do not edit the gate, the spec, or a test to pass.
~~~
