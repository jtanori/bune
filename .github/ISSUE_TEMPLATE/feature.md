---
name: Feature / Capability
about: Propose a new capability or implementation task
labels: ["type:feature", "status:ready"]
---

## Problem / Requirement
<!-- Describe the requirement and context -->

## References
<!-- ADRs, domain specs, or product contract sections -->
<!-- UI work: docs/specs/DESIGN-SYSTEM_SPEC.md + docs/specs/COMPONENT-CATALOG.md -->

## Scope & Exclusions
- In scope:
- Out of scope:

## Acceptance Criteria
- [ ] `AC-01`: 
- [ ] `AC-02`: 
- [ ] `AC-03` (UI only): existing catalog component reused/extended, or new component registered in the manifest and catalog

## Verification Plan
- Level: Static / Unit / Integration / E2E
- Command: `npm run ...`
- Environment: Local Docker / Sandbox

## Security Considerations
<!-- Auth, authorization, validation, rate-limiting -->

## Service and Tooling Plan
- Required services/tools (app/browser, database, email, storage, jobs, provider):
- Preferred environment and ports: existing local/Docker or provider test services
- If unavailable: `docs/guides/SANDBOX-TOOLCHAINS.md` — document fallback, health checks, commands, and fidelity limits
- Evidence to capture (real service vs test stub):
