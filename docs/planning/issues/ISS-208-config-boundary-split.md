# ISS-208 — Config boundary split

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Epic:** EPIC-014
- **Source:** DS-L03
- **GitHub**: #114
- **Ordering**: shares `store.config.ts` with the F-C03 free-shipping fix — same PR or explicitly ordered; see `docs/planning/BATCH-EXECUTION.md` §7 parallel-safety (`30-design-system`).
- **Status**: Backlog (blocked) — it shares `store.config.ts` with the F-C03 free-shipping fix and must be ordered with it (set 2026-12-06; the line was missing, so the tracker read this as open work).

## Problem

`store.config.ts` mixes brand identity, merchandise policy, features, inventory thresholds, navigation, and a separate theme config. Free shipping is implemented three times (copy, CartDrawer `10000`, checkout `CHECKOUT_SHIPPING_IN_CENTS = 500`). The behavioral bug is STOREFRONT-AUDIT F-C03; this issue is the config boundary.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record
- `docs/planning/STOREFRONT-AUDIT.md` F-C03 — free-shipping behavior

## Scope

- `src/config/store.config.ts` → `brand`, `policy`, `features`, `navigation` (or equivalent modules).
- Policy read model (server-resolved) for free-shipping/return window.
- Update consumers; pair with F-C03.

## Out of scope

- Changing the shipping policy value as a design decision (use the configured policy).
- Theme token work.

## Dependencies

- None for the split; coordinate F-C03 ordering.

## Acceptance criteria

- `AC-01`: Free-shipping threshold has a single source; copy, cart, and checkout agree.
- `AC-02`: Pure visual tokens stay in the theme layer; policy is not a token.
- `AC-03`: No behavioral regression; config tests updated.
- `AC-04`: F-C03 closed with evidence in the same PR or a linked one.

## Security considerations

Policy values are server-resolved and must not be client-writable. No secrets in config modules.

## Test requirements

- Unit tests for the policy read model.
- Integration test for cart/checkout agreement.
- Existing config tests updated.

## Verification

```bash
npm run test -- tests/unit
npm run test:integration
npm run typecheck
npm run lint
```

## Required evidence

- Single-source grep for the threshold.
- Cart/checkout agreement test output.
- F-C03 evidence link.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `README.md` (merchandise policy)
- `docs/domains/payments.md` if checkout copy changes

## Completion checklist

- [ ] All acceptance criteria pass with captured evidence
- [ ] `npm run verify` green (or CI green with the run linked)
- [ ] No tests, types, or lint weakened to pass
- [ ] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
