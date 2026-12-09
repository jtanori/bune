# ISS-201 — Primitive component library (atoms)

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Epic:** EPIC-014
- **Source:** DS-M01, DS-M05
- **GitHub**: #107
- **Status**: Done (2026-12-06) — 22 atoms, manifest entries, generated catalog, and unit gates green; PR #123 merged as `3fd9963` (branch head `5c2e2ec`, run 47703379502, 9/9 checks) and the post-merge `main` run 47704502344 is green, including integration, build, Playwright, evidence hygiene, and themed E2E. Owner confirmed the evidence and closed #107 (ADR-033).

## Problem

There is no shared component layer: 85 raw `<button>`, 125 `<input>`, 24 `<select>`, 16 `<table>`, 7 `<textarea>`, 14 copies of one input class string, and 14 page-local components. Every new page re-implements markup, states, and accessibility.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- Add `clsx`, `tailwind-merge`, `class-variance-authority`; add `src/lib/cn.ts`.
- `src/components/ui/`: button, icon-button, input, textarea, select, checkbox, radio, switch, label, field, card, badge, alert, spinner, skeleton, separator, visually-hidden, money, table primitives, empty-state, error-state, page-header.
- `src/components/ui/manifest.ts` — entries for every atom (name, layer, purpose, whenToUse, whenNotToUse, status, ownerSurface, tokens, a11y).
- Tests under `tests/unit/components/`.
- Regenerate `docs/specs/COMPONENT-CATALOG.md`.

## Out of scope

- Migrating existing pages (ISS-202/203/204).
- Overlay/menu primitives (Radix) — defer until an overlay is built.
- Visual redesign; atoms must reproduce the intended current look.

## Dependencies

- ISS-200 (tokens must exist before atoms consume them).

## Acceptance criteria

- `AC-01`: Every atom has a typed prop contract, `variant`/`size`/`tone` where relevant, `cn()` merge, forwarded rest, `data-slot`/`data-state`, and a visible focus ring.
- `AC-02`: `Button` defaults to `type="button"`; `loading` sets `aria-busy` and blocks activation without losing focus.
- `AC-03`: `Field` owns `id`/`htmlFor`/`aria-describedby`; errors use `role="alert"` or `aria-live`.
- `AC-04`: No atom imports `@/modules`, `@/app`, `@/infrastructure`, `server-only`, env, or the DB.
- `AC-05`: No palette class, hex, `dark:`, or themeable inline style in `ui/`.
- `AC-06`: Every `ui/*.tsx` file has a manifest entry; `npm run catalog:check` passes.
- `AC-07`: Unit tests cover variants, disabled/loading, className merge, ref/rest, and ARIA.

## Security considerations

Atoms must not introduce an XSS path: no `dangerouslySetInnerHTML`; user content is rendered as text. Icon-only controls require an accessible name.

## Test requirements

- Unit tests per atom (render, variants, states, ARIA, class merge).
- A manifest completeness test.
- An import-boundary test (no server/DB/env imports in `ui/`).

## Verification

```bash
npm run test -- tests/unit/components
npm run catalog:check
npm run typecheck
npm run lint
```

## Required evidence

- Test run output per atom group.
- Catalog entry list and manifest diff.
- A11y notes for label/error/focus per atom.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` recipes (update if the API changes)

## Implementation record (2026-12-06)

Acceptance criteria are implemented and covered by `tests/unit/components/` (165 assertions across
`cn`, `button`, `form-controls`, `display`, `structure`, and `atom-contract`). Decisions taken where
the spec left a gap are recorded in `DESIGN-SYSTEM_SPEC.md` §4.2 ("Implemented inventory") and in the
`DESIGN-SYSTEM-AUDIT.md` §13 addendum.

| AC | Evidence |
|---|---|
| AC-01 prop contract, variants, `cn()`, rest, `data-slot`/`data-state`, focus ring | Per-atom tests; `data-slot` asserted for all 22 files |
| AC-02 `type="button"`, `aria-busy`, activation blocked without losing focus | `button.test.tsx`; loading never sets native `disabled` |
| AC-03 `Field` owns id/`htmlFor`/`aria-describedby`, error is `role="alert"` | `form-controls.test.tsx` (nine Field cases) |
| AC-04 no app/modules/infrastructure/server-only/env/DB import | `atom-contract.test.ts` scans import specifiers |
| AC-05 no palette class, hex, `dark:`, themeable inline style | `atom-contract.test.ts` (comment-stripped) |
| AC-06 manifest entry for every `ui/*.tsx`; catalog current | `atom-contract.test.ts` + `npm run catalog:check` |
| AC-07 variants, disabled/loading, className merge, ref/rest, ARIA | Per-atom tests |

Local gates: `npm run typecheck` PASS, `npm run lint` PASS (0 warnings), `npm run catalog:check` PASS,
`npm run test:unit` PASS, `npm run audit:settings` PASS. CI on PR #123 passes every check, including
Gate 4 integration, Gate 5 production build, and Gate 6 Playwright.

Re-verified after merging `main` @`083b5dc` into the branch (merge commit `4c52b64`, run
`47702863502`): typecheck, lint, `catalog:check`, `audit:settings`, and `test:unit`
(**80 files / 1,068 tests** — the extra files/tests are `main`'s new session-signing and email-transport
suites) all pass, and the 165 atom assertions are unaffected. Captured runs: [`reports/ISS-201-LOCAL-EVIDENCE.md`](../../../reports/ISS-201-LOCAL-EVIDENCE.md).

Deferred within the plan: the remaining molecules the catalog listed against `ISS-201`
(`FormField`, `SearchField`, `PriceBlock`, `QuantityStepper`, `PaginationBar`) were not built because
nothing consumes them yet; the planned list now attributes each to the issue that first needs it
(`ISS-202`, `ISS-203`, `ISS-204`), per the promotion rule in spec §2.2.

## Completion checklist

- [x] All acceptance criteria pass with captured evidence
- [x] `npm run verify` green (or CI green with the run linked) — CI run 47686328620, all checks pass
- [x] No tests, types, or lint weakened to pass
- [x] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
