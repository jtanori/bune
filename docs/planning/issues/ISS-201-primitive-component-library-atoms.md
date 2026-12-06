# ISS-201 — Primitive component library (atoms)

- **Epic:** EPIC-014
- **Source:** DS-M01, DS-M05
- **GitHub**: #107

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

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked)
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
