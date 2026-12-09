# ISS-210 — Component catalog, contributor guide, and anti-duplication

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Epic:** EPIC-014
- **Source:** DS-M01, DS-M05, DS-L01, DS-L02 (discoverability)
- **GitHub**: #115
- **Status**: Ready (partially implemented) — the catalog, guide, and anti-duplication preflight shipped in Phase A; templates and the dry-run review remain (set 2026-12-06; the line was missing, so the tracker read this as open work).

## Problem

The standard and atoms can exist and still be duplicated by the next agent, because the first file an agent reads (`AGENTS.md`) did not point at the spec, and there was no inventory of what already existed. This issue is the continuity layer that keeps the contract discoverable after the migration.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- `src/components/ui/manifest.ts` with required fields from spec §4.10 (seed landed; extend as atoms/surfaces ship).
- `scripts/generate-component-catalog.ts` + `catalog:build`/`catalog:check` (seed landed).
- `docs/specs/COMPONENT-CATALOG.md` — generated, grouped by layer, with a planned section.
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — start-here guide (seed landed; refine after Sprint 0).
- `AGENTS.md` read-list + Always rules + Doc-Touch row (landed).
- `WORKFLOW.md` §1/§4/§5, `ISSUE-STANDARD.md`, PR template, feature template (landed).

## Out of scope

- Building the atoms/surfaces (ISS-201/203/204).
- A documentation website or Storybook.

## Dependencies

- ISS-200/ISS-201 (naming/atoms must exist to complete the catalog). Seed landed in Phase A.

## Acceptance criteria

- `AC-01`: `AGENTS.md` names the contributor guide, the spec, and the catalog before `THEMING_SPEC`.
- `AC-02`: `COMPONENT-CATALOG.md` is generated from the manifest; `catalog:check` fails on drift; every `ui/`, `patterns/`, `blocks/`, `surfaces/` file is listed.
- `AC-03`: Each manifest entry has purpose, whenToUse, whenNotToUse, status, ownerSurface, tokens, a11y; deprecated entries name `replacedBy`.
- `AC-04`: The guide contains the six-link read chain, one-page architecture, catalog link, no-duplicate preflight, recipes, how theming works, what CI does/doesn't catch, and the first-task checklist.
- `AC-05`: Issue and PR templates require naming the closest catalog entry and regenerating the catalog.
- `AC-06`: A dry-run UI task finds the right existing component and layer without reading the whole repo.

## Security considerations

The guide must not imply CI catches semantic duplication. It must state the review control explicitly. No secrets or internal URLs in examples.

## Test requirements

- Unit test for the manifest/catalog generator.
- A dry-run onboarding review with a real small task.
- CI `catalog:check`.

## Verification

```bash
npm run catalog:check
npm run test -- tests/unit/component-catalog.test.ts
grep -rn "DESIGN-SYSTEM_SPEC\|COMPONENT-CATALOG\|DESIGN-SYSTEM-CONTRIBUTING" AGENTS.md
```

## Required evidence

- Catalog `--check` output.
- Onboarding dry-run notes (component chosen, layer, manifest step).
- AGENTS/WORKFLOW/template grep output.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `AGENTS.md`, `docs/agent-workflow/WORKFLOW.md`, `docs/agent-workflow/ISSUE-STANDARD.md`
- `.github/PULL_REQUEST_TEMPLATE.md`, `.github/ISSUE_TEMPLATE/feature.md`
- `README.md` docs index

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked)
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
