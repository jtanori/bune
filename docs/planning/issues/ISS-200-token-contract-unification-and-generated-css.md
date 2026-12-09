# ISS-200 — Full §3.3 token foundation + generated CSS

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Epic:** EPIC-014
- **Source:** DS-H01, DS-H03, DS-M04, DS-M05
- **GitHub**: #106
- **Status**: Done (2026-12-06) — token contract unified and generated CSS in place; implementation merged in PR #122 (all CI gates green, run 47673317562 on `783366e`), and the post-merge `main` CI run 47704502344 is green. Owner confirmed the evidence and closed #106, per ADR-033.

## Problem

The repository had incompatible color vocabularies, while typography scales/line heights, spacing,
shape/border widths, elevation, motion, layout, component geometry, and density were not part of a
complete preset contract. The legacy `ThemePreset.layout` also mixed page-composition switches with
visual design tokens. Presets could not reliably drive the UI or be validated as a complete design
system.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` §3.3–§3.7 — authoritative token and contrast contract
- `docs/specs/THEMING_SPEC.md` — preset generation/runtime contract
- `docs/specs/PAGES_SPEC.md` — screen and slot customization boundaries
- `docs/adr/ADR-034-component-surface-token-architecture.md` — architecture decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes

## Scope

- Add typed, required contracts for every §3.3 token family: semantic colors; typography families,
  size/line-height scales, weights, tracking/leading and prose width; primitive/semantic spacing;
  radii, border/ring widths; elevation; motion; containers/gutter/header/z-index; and component
  geometry with comfortable/compact density values.
- Supply complete values for each bundled preset. Every semantic color exists in both light and dark;
  shared token families and both geometry densities exist for every preset.
- Validate required keys, safe CSS values, unique/safe preset IDs, and §3.7 contrast pairs before CSS
  is emitted. Theme packs must pass the same validator.
- Generate deterministic checked-in `src/themes/generated/themes.css`: semantic raw + `-rgb` color
  variables for all modes, shared family values, compact-density overrides, and system-mode media
  rules. Import the artifact once at the root; do not inject per-request CSS or interpolate cookies.
- Map every §3.3 family into Tailwind utilities while preserving color-alpha support.
- Keep the preset ID set aligned with the closed cookie allowlist and enforce generated CSS freshness
  and a documented gzip-size budget.
- Remove the legacy root `ThemePreset.layout` field and its page-composition values. Keep the §3.3
  layout-token family separately as `ThemePreset.layoutTokens`; composition customization belongs to
  typed screen/slot overrides.
- Add contract, CSS generation, validation/contrast, Tailwind compilation, cookie, and density tests.

## Out of scope

- Visual redesign and broad migration of every component to the new tokens (ISS-205 / surface issues).
- Business logic, authz, pricing, inventory, booking, legal behavior.
- Tailwind 4 `@theme` migration (follow ISS-160).

## Dependencies

- None. The generated token foundation is a dependency of subsequent design-system adoption work.

## Acceptance criteria

- `AC-01`: Every bundled preset validates the full §3.3 contract. Every required semantic color exists
  in light and dark; every shared family and both comfortable/compact geometry sets are present.
- `AC-02`: Every color emits raw and `-rgb` CSS variables in both modes; `bg-surface-card/80` and
  representative classes from every non-color token family compile to their token variables.
- `AC-03`: Generated CSS is deterministic/current, includes only allowlisted preset IDs, contains
  light/dark/system and compact-density rules, and remains inside the gzip budget.
- `AC-04`: Required §3.7 contrast pairs pass for every bundled preset in light and dark; unsafe or
  incomplete preset values are rejected before CSS generation.
- `AC-05`: `<html>` carries allowlisted `data-theme`, `data-mode`, and `data-density` values from
  server-validated cookies; no request data is interpolated into CSS and no theme `<style>` is injected.
- `AC-06`: The legacy root `ThemePreset.layout` field and values are absent. Required layout tokens are
  exposed separately as `layoutTokens`; docs direct composition changes to screen/slot overrides.
- `AC-07`: A runtime fixture proves changing preset/mode changes the shell and key controls, compact
  density changes control geometry without markup branches, and values survive reload.

## Security considerations

Theme IDs and cookie values are validated against a closed allowlist. CSS color, length, duration,
easing, shadow, and identifier values are validated before generation. Generated CSS is static and
contains no request data; no arbitrary CSS or component source is accepted from runtime packs.

## Test requirements

- Unit completeness/validation/contrast coverage for all bundled presets and both color modes.
- CSS determinism, RGB channel, shared-family, compact-density, and representative Tailwind compilation
  assertions; check the generated artifact and gzip budget.
- Server attribute/cookie unit coverage plus a Playwright smoke for shell, controls, modes, density,
  reload, and absence of injected theme styles.

## Verification

```bash
npm run theme:css
npm run theme:check
npm run test -- tests/unit/design-tokens.test.ts tests/unit/theming.test.ts tests/unit/theme-pack.test.ts tests/unit/theme-activation.test.ts
npm run typecheck
npm run lint
npx playwright test tests/e2e/theme-token-contract.spec.ts
```

The browser smoke requires the app's local PostgreSQL and other test services. Record any unavailable
service as a verification blocker rather than marking the issue Done.

## Required evidence

- `design-tokens` test output covering all token keys, contrast pairs, both modes, density and mappings.
- Generated `themes.css` diff/size and the `theme:check` result.
- DOM/runtime assertion for attributes, theme/density switching, reload persistence, and no injected style.
- Evidence that removed page-composition config is absent and screen/slot overrides remain the route.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` §§3.3–3.7
- `docs/specs/THEMING_SPEC.md` token and runtime contract
- `docs/specs/PAGES_SPEC.md` screen/slot customization direction
- `docs/planning/issues/ISS-205-token-expansion-ii.md` (adoption/migration only; no duplicate foundation)
- `docs/planning/ISSUES.md`, `docs/planning/EPICS.md`, `docs/planning/DESIGN-SYSTEM-AUDIT.md`, and the GitHub issue bodies
- `README.md` theming layer description

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked)
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
