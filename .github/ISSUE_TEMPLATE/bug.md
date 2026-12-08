---
name: Defect / Bug Report
about: Report a verification failure or runtime defect
labels: ["type:bug", "status:ready"]
---

<!-- ISS-206 (#112) coordination: keep shared UI references aligned with the authoritative spec, catalog, and contributor guide. -->

## Description
<!-- What failed and what was expected -->

## Steps to Reproduce
1. Command executed:
2. Environment:
3. Error output:

## UI / Component Catalog (if applicable)
- Design-system rules: `docs/specs/DESIGN-SYSTEM_SPEC.md`
- Closest entry in `docs/specs/COMPONENT-CATALOG.md`:
- Reuse / extend / create (and why):
- Contributor guide: `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`

## Impact
<!-- Affected domains and security implications -->

## Proposed Fix & Verification
- Fix:
- Verification command:
- If UI inventory changes: `npm run catalog:build` then `npm run catalog:check`
