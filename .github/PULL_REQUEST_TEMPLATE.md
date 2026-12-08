## Description

<!-- What changed, and why. Link the issue this closes. -->
<!-- ISS-206 (#112) coordination: keep shared UI prompts aligned with the spec, generated catalog, and contributor guide. -->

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
- [ ] UI: read `docs/specs/DESIGN-SYSTEM_SPEC.md` and `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`; name the closest entry in `docs/specs/COMPONENT-CATALOG.md`; reuse/extend it, or create with a reason
- [ ] UI: manifest updated and `npm run catalog:build` regenerated; `npm run catalog:check` passes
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
