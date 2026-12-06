# ISS-206 — Theming prompts and docs rewrite

- **Epic:** EPIC-014
- **Source:** DS-L01, DS-L02
- **GitHub**: #112
- **Status**: Ready (all dependencies met) — the catalog, manifest, and generated docs it must match landed in PR #123 (set 2026-12-06; the line was missing, so the tracker read this as open work).

## Problem

The four prompts describe a contract that does not exist (`secondary`, `background`, `surface` as separate tokens; no completeness/contrast/validation). Documentation teaches inline `style={{ var(--…) }}` and claims WCAG compliance the UI does not yet prove. There is no component-build or audit prompt.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- Replace the six prompts in `docs/prompts/` from the landed prompt set.
- `docs/specs/THEMING_SPEC.md` §5 and slot/screen status.
- `README.md` theming/accessibility/docs index.
- `docs/adr/README.md`, ADR-030, AGENTS matrix.
- Component catalog link and contributing-guide link.

## Out of scope

- Re-running the audit (that is the audit prompt's job).
- Rewriting unrelated domain docs.

## Dependencies

- ISS-200 (naming must be final). Drafting can start earlier.

## Acceptance criteria

- `AC-01`: Every prompt opens with the shared preamble and points at `DESIGN-SYSTEM_SPEC.md` and `COMPONENT-CATALOG.md`.
- `AC-02`: No prompt asks for a token/field that does not exist.
- `AC-03`: Docs match code: palette count, screen implementation status, slot status, WCAG claim.
- `AC-04`: The cross-file greps in `PROCESS-INTEGRATION.md` §12 pass.
- `AC-05`: `README.md` indexes all six prompts and the catalog/guide.

## Security considerations

Prompts must preserve the legal/checkout invariants and must not instruct agents to bypass CSP or weaken tests.

## Test requirements

- Documentation consistency greps.
- A dry run of the component-build prompt on a trivial atom (review only).

## Verification

```bash
grep -l "DESIGN-SYSTEM_SPEC" docs/prompts/*.md
grep -l "COMPONENT-CATALOG" docs/prompts/*.md
grep -rn "four audits" docs/planning/AUDIT-PROCEDURE.md
grep -rn "all ten.*implement\|10/10.*screen" docs README.md
```

## Required evidence

- Grep output (expected hits and expected empty results).
- Diff summary of the six prompts.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `docs/prompts/*` (all six)
- `README.md` docs index

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked)
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
