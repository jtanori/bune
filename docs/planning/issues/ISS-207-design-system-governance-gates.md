# ISS-207 — Design-system governance gates

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Epic:** EPIC-014
- **Source:** DS-M05
- **GitHub**: #113
- **Status**: Backlog (blocked) — depends on ISS-200…ISS-206, of which ISS-202…ISS-206 are outstanding. Two of the declared gates already run locally (`catalog:check`, `theme:check`) but neither is wired into `verify.sh` or CI; the rest target artifacts ISS-205/ISS-206 must produce first. Released as those land; the wiring for the existing two can start earlier.

## Problem

Nothing prevents the audit findings from returning: token-completeness/contrast checks now cover the full §3.3 foundation, but palette-class, manifest, slot-usage, comprehensive static gates, and generated-CSS verification in `verify` still need governance. The legacy page-composition `ThemePreset.layout` contract and `allowRuntimeThemePreview` were removed under ISS-200; the governance gate must prevent them from returning. The theme runtime e2e matrix is also still pending.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- `scripts/audit/design-system.ts` + `scripts/verify.sh` wiring.
- `tests/unit/design-tokens.test.ts` (extend), `tests/unit/component-catalog.test.ts`, `tests/integration/surfaces/*`, `tests/e2e/theme-matrix.spec.ts`.
- Optional gated `src/app/[locale]/dev/design/page.tsx`.

## Out of scope

- Fixing the findings themselves (ISS-200..206).
- Visual regression tooling (ISS-209, reserved).

## Dependencies

- ISS-200..ISS-206.

## Acceptance criteria

- `AC-01`: Gates cover palette, raw elements, `dark:`, themeable inline styles, token completeness, contrast, CSS freshness, manifest coverage, slot usage, and surface size.
- `AC-02`: Warn mode produces a report; error mode fails `verify`.
- `AC-03`: Warn→error flip has migration evidence attached.
- `AC-04`: No false positives on generated CSS, presets, SVG assets, or documented migration allowlists.
- `AC-05`: `catalog:check` runs in `verify`.

## Security considerations

The gate must not be disabled or allowlisted to hide a real finding; allowlists are explicit, dated, and reviewed.

## Test requirements

- Unit tests for each gate rule.
- A deliberately broken fixture that fails the gate.
- CI run showing the gate in warn and error modes.

## Verification

```bash
npm run catalog:check
npm run test -- tests/unit/design-tokens.test.ts tests/unit/component-catalog.test.ts
bash scripts/verify.sh
```

## Required evidence

- Gate report (warn) and failing fixture.
- CI run link for the error-mode flip.
- Allowlist review note.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `docs/planning/AUDIT-PROCEDURE.md` §1.7
- `AGENTS.md` Always rules

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked)
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
