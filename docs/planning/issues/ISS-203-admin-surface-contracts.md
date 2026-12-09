# ISS-203 — Admin surface contracts

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Epic:** EPIC-014
- **Source:** DS-M02, DS-H02, DS-M01 (page-local components)
- **GitHub**: #109
- **Status**: In progress — PR #141 review reproduced AC-02 retry and missing-detail HTTP-status regressions despite green existing tests/CI. See [verified fix plan](../ISS-203-PR-141-REVIEW-PLAN.md); implementation fixes and closeout pending. Keep #109 open.

## Problem

Admin is the largest surface gap: 28 TSX files, 26 with palette classes, and a 148-line hardcoded shell with 36 palette utilities and 12 repeated nav-link class strings. No admin surface contract exists, so a theme cannot replace it and pages drift.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- New `src/components/surfaces/`: `AdminShell`, `AdminTemplate`, `AdminPageHeader`, `AdminDataTable`, `AdminFilterBar`, `AdminEmptyState`, `AdminFormSection`, `AdminStatCard`, `AdminStatusBadge`.
- Migrate all 28 `src/app/[locale]/admin/**/*.tsx`, starting with dashboard, orders, customers, products, inventory.
- Fold account (`account/page.tsx`) and auth surfaces into shared templates where structure is shared.
- Surface contract tests with fixture props.

## Out of scope

- Changing authorization rules or revenue-opacity policy (authz stays in the service/route layer).
- Redesigning the admin IA.

## Dependencies

- ISS-200, ISS-201, ISS-202.

## Acceptance criteria

- `AC-01`: One admin shell; no page re-declares chrome/nav; role-aware nav comes from props, never the DB.
- `AC-02`: Every list has empty/loading/error, pagination, and a stable table contract.
- `AC-03`: Collaborator views never receive `totalInCents`/`subtotalInCents`.
- `AC-04`: Density switch works (`data-density="compact"`).
- `AC-05`: Surface contract tests render each surface with fixture props and slot overrides.
- `AC-06`: Zero palette classes in admin/account/auth files.
- `AC-07`: No admin page over 250 lines without an extracted surface/organism.

## Security considerations

Admin authz and revenue opacity are non-negotiable. The shell must not fetch; the route passes role/capabilities. No PII in client props beyond what the page already renders.

## Test requirements

- Surface contract tests (states, regions, slots).
- Existing admin integration/e2e tests.
- A static palette-class count for admin/account/auth.

## Verification

```bash
npm run test -- tests/integration/surfaces
npm run test:e2e -- tests/e2e/admin
npm run typecheck
npm run lint
```

## Required evidence

- Admin palette-class count before/after.
- Contract test output per surface.
- Density switch evidence.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `docs/specs/ADMIN_SPEC.md` (surface contract + density)
- `docs/specs/PAGES_SPEC.md` §4.2

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked) — equivalent local gates pass individually (see review); current-branch CI still required, not the historical merged PR #138 run
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached

### PR #141 correction status (2026-12-08)

Merged main session-revocation changes; six verified in-scope review findings
implemented. Full local checks pass (1,262 unit, 242 integration, 64 standard
browser plus 1 separate themed browser). See
[closeout evidence](../ISS-203-CLOSEOUT-REVIEW.md) for per-route proof and sandbox
fidelity limits. New-head CI and closeout review remain pending: keep #109 open.
Deep-offset performance remains unmeasured in #144; history is not truncated.
