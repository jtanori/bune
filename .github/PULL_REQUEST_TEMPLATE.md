## Description

<!-- What changed, and why. Link the issue this closes. -->

Closes #

## Verification Evidence (Mandatory)

| Criterion | Level | Command | Result | Evidence File |
| --------- | ----- | ------- | ------ | ------------- |
| `AC-01`   |       |         |        |               |

## Pre-Merge Checklist

- [ ] `npm run typecheck` passes
- [ ] `npm run lint` passes
- [ ] `npm run test:unit` passes
- [ ] `npm run test:integration` passes (real DB)
- [ ] `npm run doctor` passes (all services healthy)
- [ ] No mocks used for infrastructure claims
- [ ] Documentation updated
- [ ] UI: closest `COMPONENT-CATALOG.md` entry named; reused/extended, or new with a reason
- [ ] UI: manifest updated and `npm run catalog:build` regenerated (no drift)
- [ ] UI: no palette classes, hex, `dark:`, or themeable inline styles
- [ ] UI: states (empty/loading/error/disabled) and a11y (label/error/focus) covered
- [ ] UI: surface/region/slot contract preserved; legal/checkout invariants untouched

---

<!--
HOW ISSUES CLOSE

Write `Closes #123` in the Description above — not in this comment block — and GitHub
closes #123 the moment this PR merges to `main`. No script, no reconciliation, no
second copy of the status. That is the whole mechanism; see ADR-037.

Keywords GitHub understands: Closes, Fixes, Resolves (and closed/fixed/resolved).
Each accepts one issue per line. For several issues:

    Closes #108
    Closes #109

Use `Refs #110` for related work this PR does *not* finish — that links without
closing. Getting this wrong is the one way an issue silently stays open after the
work ships, which is what `issue-link` in CI warns about.
-->
