---
name: Feature / Capability
about: Propose a new capability or implementation task
labels: ["type:feature", "status:ready"]
---

## Problem / Requirement

<!-- Describe the requirement and context -->

## References

<!-- ADRs, domain specs, or product contract sections -->
<!-- UI work: docs/specs/DESIGN-SYSTEM_SPEC.md, docs/specs/COMPONENT-CATALOG.md, and docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md -->
<!-- ISS-206 (#112) coordination: keep these shared references aligned when the design-system docs move. -->

## Scope & Exclusions

- In scope:
- Out of scope:

## Acceptance Criteria

- [ ] `AC-01`:
- [ ] `AC-02`:
- [ ] `AC-03` (UI only): name the closest catalog component; reuse/extend it, or register a new component with a reason

## Verification Plan

- Level: Static / Unit / Integration / E2E
- Command: `npm run ...`
- Catalog command (when UI inventory changes): `npm run catalog:build` then `npm run catalog:check`
- Environment: Local Docker / Sandbox

## Security Considerations

<!-- Auth, authorization, validation, rate-limiting -->

## Service and Tooling Plan

- Required services/tools (app/browser, database, email, storage, jobs, provider):
- Preferred environment and ports: existing local/Docker or provider test services
- If unavailable: `docs/guides/SANDBOX-TOOLCHAINS.md` — document fallback, health checks, commands, and fidelity limits
- Evidence to capture (real service vs test stub):
