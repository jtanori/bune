# ISS-205 — Token expansion II: type, space, elevation, motion, layout, component, density

- **Epic:** EPIC-014
- **Source:** DS-M04, DS-M05
- **GitHub**: #111

## Problem

Token families are incomplete: three font families, five radii, no spacing, type scale, elevation, motion, layout, component geometry, or density tokens. Visual values live in utilities instead: 52 `shadow-sm`, 32 `shadow-xs`, 110 `rounded-md`, 288 `text-xs`, 42 arbitrary values, 7 inline styles, 15 `max-w-7xl`.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- `types.ts`/`presets.ts`/generated CSS/Tailwind mapping: type scale + leadings, weights, spacing (primitive + semantic), radii/border widths/ring, elevation, motion, layout, component geometry, density.
- Migrate `text-[10px]`, `text-[11px]`, `shadow-xs/sm/md`, `rounded-md/lg/xl`, `max-w-7xl`, `px-4 sm:px-6 lg:px-8`.
- `prefers-reduced-motion` base rule.
- Extend the completeness test to the new families.

## Out of scope

- Visual redesign; values must map to the current look.
- RTL pass (logical properties in new components only).

## Dependencies

- ISS-200. Runs with ISS-203/ISS-204 migration.

## Acceptance criteria

- `AC-01`: Every family in spec §3.3 exists and is consumed.
- `AC-02`: Arbitrary text values are zero in components (documented decorative exceptions only).
- `AC-03`: No visual regression beyond intended token values (screenshot or manual evidence).
- `AC-04`: Density overrides component geometry without markup changes.
- `AC-05`: Completeness test covers the new families; `theme:css --check` passes.

## Security considerations

No new runtime input. Motion tokens respect `prefers-reduced-motion`; no essential information in animation.

## Test requirements

- Unit completeness/contrast tests extended.
- Theme × density smoke.
- Manual visual spot-check at each sprint exit.

## Verification

```bash
npm run test -- tests/unit/design-tokens.test.ts
npm run theme:css -- --check
npm run typecheck
npm run lint
```

## Required evidence

- Token family list and completeness output.
- Arbitrary-value count before/after.
- Density screenshot/description.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `docs/specs/THEMING_SPEC.md` token usage

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked)
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
