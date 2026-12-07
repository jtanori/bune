# ISS-205 — Token adoption and density migration: type, space, elevation, motion, layout, component

- **Epic:** EPIC-014
- **Source:** DS-M04, DS-M05
- **GitHub**: #111
- **Status**: Backlog (blocked) — it consumes token families ISS-200 defined but the migration sites are surface work owned by ISS-203/204 (set 2026-12-06; the line was missing, so the tracker read this as open work).

## Problem

ISS-200 establishes the complete §3.3 token foundation: required families are typed, validated, emitted
by the deterministic CSS generator, and mapped to Tailwind. Existing screens still rely on raw utilities
and arbitrary values, so many tokens are not consumed and compact density is not yet applied through
surface composition. This issue now owns adoption/migration, not a second implementation of the token
model.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- Consume the existing semantic type, spacing, shape, elevation, motion, layout, component-geometry,
  and density tokens through Tailwind utilities; do not duplicate their definitions in presets/types.
- Migrate `text-[10px]`, `text-[11px]`, `shadow-xs/sm/md`, `rounded-md/lg/xl`, `max-w-7xl`, and
  `px-4 sm:px-6 lg:px-8` where the matching contract token preserves the existing appearance.
- Apply compact geometry through `[data-density="compact"]` without markup branching; coordinate the
  admin density switch with ISS-203.
- Keep `prefers-reduced-motion` behavior and `npm run theme:check` green.
- Extend consumer/completeness evidence only when it identifies a missing mapping or a real value gap;
  new tokens require a documented gap and review rather than a duplicate name.

## Out of scope

- Re-defining token types, preset values, generator, generated CSS, or Tailwind foundations (ISS-200).
- Visual redesign; values must map to the current look.
- RTL pass (logical properties in new components only).

## Dependencies

- ISS-200. Runs with ISS-203/ISS-204 migration.

## Acceptance criteria

- `AC-01`: Every family in spec §3.3 is consumed by the appropriate Tailwind utility or a documented
  surface-level token use; no duplicate token vocabulary is introduced.
- `AC-02`: Arbitrary text values are zero in components (documented decorative exceptions only).
- `AC-03`: No visual regression beyond intended token application (screenshot or manual evidence).
- `AC-04`: Density overrides component geometry without markup changes.
- `AC-05`: Completeness and consumer tests pass; `npm run theme:check` is current.

## Security considerations

No new runtime input. Motion tokens respect `prefers-reduced-motion`; no essential information is
communicated only through animation.

## Test requirements

- Unit completeness/contrast tests remain green and are extended for any real mapping gaps.
- Theme × density smoke; verify comfortable and compact geometry.
- Manual visual spot-check at each sprint exit.

## Verification

```bash
npm run test -- tests/unit/design-tokens.test.ts
npm run theme:check
npm run typecheck
npm run lint
```

## Required evidence

- Token family consumption list and completeness output.
- Arbitrary-value count before/after.
- Density screenshot/description and visual spot-check.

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
