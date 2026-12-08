---
name: Plan (analysis → issues)
about: Record an analysis, audit result, or design decision, and break it into tracked issues
labels: ["type:planning"]
---

<!--
This template exists because the most common planning artifact in this repo is not
a feature request: it is "here is what I found, now break it into work." That belongs
in an issue you can comment on, review, and close — not in a parallel document under
docs/planning/ that has to be reconciled against GitHub later.

If you are writing a spec file instead of filling this in, stop. Write it here.
-->

<!-- ISS-206 (#112) coordination: keep shared UI references aligned with the authoritative spec, catalog, and contributor guide. -->

## Context

<!-- What prompted this? An audit, a bug, a conversation, a decision that needs recording. -->

## Evidence

<!-- Commands, file:line references, run IDs, measured numbers. An assertion without
     evidence is an opinion — see docs/agent-workflow/EVIDENCE-STANDARD.md. -->

| Claim | How it was verified |
| ----- | ------------------- |
|       |                     |

## UI component preflight (if applicable)

- Design-system rules: `docs/specs/DESIGN-SYSTEM_SPEC.md`
- Closest entry in `docs/specs/COMPONENT-CATALOG.md`:
- Reuse / extend / create and reason:
- Contributor guide: `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`
- Inventory verification when changed: `npm run catalog:build` then `npm run catalog:check`

## The decision

<!-- What we are doing, and — more usefully — what we are deliberately not doing. -->

### Non-goals

-

## Work breakdown

<!-- Child issues as a checklist. These become the tracked work; this issue becomes
     the context that explains why they exist and stays open until the last one closes. -->

- [ ] #...
- [ ] #...

## Risks

| Risk | Mitigation |
| ---- | ---------- |
|      |            |

## Open questions

<!-- Decisions that are the owner's to make, not the author's to assume. If answering
     one would change the work, say so explicitly and wait. -->

1.

## Service and tooling plan (when applicable)

<!-- Identify app/browser, database, email, storage, jobs or provider dependencies,
     ports, startup/health checks and verification. Prefer existing local/Docker
     or provider test services. If unavailable, see docs/guides/SANDBOX-TOOLCHAINS.md;
     record substitute limitations and real-service evidence needed. -->
