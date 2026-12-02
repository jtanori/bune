# Agent Operating Procedure

This is the mandatory sequence for every development effort in this repo.
It applies to AI agents and human engineers equally.

## 1. The Sequence

1. Understand - Read AGENTS.md, PRODUCT-CONTRACT.md, ARCHITECTURE.md,
   DOMAIN-MAP.md, relevant ADRs, domain specs, and current issue state.
2. Inspect - Inspect actual code, dependencies, env, tests, and integration
   config. Never assume docs match code without checking.
3. Plan - Analyze work, identify dependencies and risks, produce or update
   the milestone/epic/issue plan before implementation.
4. Baseline - Run setup, verify, and doctor. Record existing failures in
   docs/planning/BASELINE.md so new failures are attributable.
5. Implement - Work through approved issues in dependency order. Keep
   changes scoped. Preserve architectural boundaries.
6. Verify - Run required tests and real integration checks. Capture
   evidence for each acceptance criterion.
7. Review - Inspect diff, security impact, migrations, error handling,
   docs, and regression risk.
8. Report - Update issue status. Report completed, failed, blocked, and
   unverified work separately and honestly.

## 2. Mandatory Rules

- Never claim verification without captured, reproducible evidence.
- Never replace a real integration with a mock to make a test pass.
- Never bypass auth, authorization, or validation.
- Never weaken tests, types, or lint to obtain a passing build.
- Never silently ignore failures or overwrite .env.local.
- Never perform destructive DB operations without an explicit
  development-environment guard and confirmation.
- Never introduce a dependency or architectural change without an ADR.
- Never redefine an acceptance criterion after implementation. Propose
  the change and its reason transparently instead.

## 3. Status Vocabulary

Every feature and integration is reported as exactly one of:

- Verified - implemented and proven with evidence
- Implemented-unverified - code exists, proof is incomplete
- Failed - verification exposed a defect
- Blocked - external dependency or decision prevents verification

Backlog or not-started is reported separately. There is no fifth state.

## 4. Reference Docs

- PLANNING.md - milestone/epic/issue hierarchy and planning rules
- ISSUE-STANDARD.md - issue fields and lifecycle
- VERIFICATION-STANDARD.md - verification levels and real-integration rule
- EVIDENCE-STANDARD.md - evidence record format
- COMPLETION-STANDARD.md - epic, milestone, and project gates
