# ISS-202 — Migrate auth, owner setup, and admin forms to atoms

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Epic:** EPIC-014
- **Source:** DS-H01 (invalid utilities), DS-M01
- **GitHub**: #108
- **Status**: Ready (all dependencies met) — atoms landed in PR #123 and the design-system tracker defects are fixed (set 2026-12-06; the line was missing, so the tracker read this as open work).

## Problem

The first screens an operator touches contain invalid utilities and copied input markup: `login`, `register`, owner `setup`, `admin/products/new`, and `product-details-form`. They have no button background, no input border, and no visible focus ring in some states.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- `src/app/[locale]/login/page.tsx` and `register/page.tsx`.
- `src/app/[locale]/admin/setup/page.tsx`.
- `src/app/[locale]/admin/products/new/page.tsx`.
- `src/app/[locale]/admin/products/[id]/edit/product-details-form.tsx`.
- Any other file still using `border-neutral-300` / `primary-600` copy-paste.

## Out of scope

- Changing field names, validation rules, or submission behavior.
- Redesigning the auth/admin flows.
- ISS-170 product-create logic (coordinate, do not re-implement).

## Dependencies

- ISS-200, ISS-201 (both Done).
- **ISS-170 is Done** (PR #102): the earlier "coordinate with ISS-170" note no longer applies, and `admin/products/new` and `product-details-form` are free to migrate.
- **Ordering (soft):** ISS-214 (#129) reformats ~343 files, including the five this issue migrates. Landing ISS-214 first avoids a rebase through a 7,000-line diff; landing this first is fine but will need that rebase.

## Acceptance criteria

- `AC-01`: Zero palette classes and zero invalid utilities in the listed files.
- `AC-02`: All controls use `Field`/`Input`/`Select`/`Textarea`; labels and errors are associated; focus is visible.
- `AC-03`: Submitted field names/values are unchanged; the diff is markup migration, not behavior change.
- `AC-04`: Existing unit/integration/e2e tests still pass without weakening assertions.
- `AC-05`: One duplicate input class string is removed from the repository (count check).

## Security considerations

No change to authz, session handling, or input validation. Do not log credentials or tokens. Preserve MFA and owner-only boundaries.

## Test requirements

- Unit tests for validation/error rendering.
- Existing auth/admin integration tests.
- E2E smoke for login, register, setup, and product create.

## Verification

```bash
npm run test -- tests/unit
npm run test:integration
npm run typecheck
npm run lint
```

## Required evidence

- Before/after class-string count.
- Test output for auth/admin flows.
- Screenshots or DOM assertions for focus/labels/errors.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `docs/specs/ADMIN_SPEC.md` if an admin form contract changes

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked)
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
