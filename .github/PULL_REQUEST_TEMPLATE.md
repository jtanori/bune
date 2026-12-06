## Description
<!-- Summary of changes and issue link -->
Closes #

## Verification Evidence (Mandatory)
| Criterion | Level | Command | Result | Evidence File |
|---|---|---|---|---|
| `AC-01` | Integration | `npm run test:integration` | PASS | `reports/...` |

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
