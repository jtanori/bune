# Agent Operating Procedure

This is the mandatory sequence for every development effort in this repo.
It applies to AI agents and human engineers equally.

## 1. The Sequence

1. Understand - Read AGENTS.md, PRODUCT-CONTRACT.md, ARCHITECTURE.md,
   DOMAIN-MAP.md, relevant ADRs, domain specs, and current issue state.
2. Inspect - Inspect actual code, dependencies, env, tests, and integration
   config. Never assume docs match code without checking. For UI work, also
   search `docs/specs/COMPONENT-CATALOG.md` before deciding to create anything.
   For issues needing an app, browser, database, mail, object storage, jobs, or
   other services, read `docs/guides/SANDBOX-TOOLCHAINS.md` at issue start:
   inventory prerequisites and ports, prefer working local/Docker or real test
   services, and use sandbox alternatives only when those are unavailable.
3. Plan - Analyze work, identify dependencies and risks, produce or update
   the milestone/epic/issue plan before implementation. Record the selected
   service setup, verification commands, and fidelity limits in the issue or
   handoff before implementing.
4. Baseline - Run setup, verify, and doctor. Record existing failures in
   docs/planning/BASELINE.md so new failures are attributable. Setup and doctor
   assess Docker; a failure there is not proof that sandbox alternatives cannot
   run. Follow `docs/guides/SANDBOX-TOOLCHAINS.md` (service map + fallback
   recipes) and report Docker/service failures honestly.
5. Implement - Work through approved issues in dependency order. Keep
   changes scoped. Preserve architectural boundaries.
6. Verify - Run required tests and real integration checks for the batch
   (cheapest sufficient gate during iteration; full suite once at completion -
   see §7 and `VERIFICATION-STANDARD.md` §4). Capture evidence for each
   acceptance criterion.
7. Document - Apply the ADR-030 Doc-Touch Matrix: update every mandatory
   document for the subsystems touched, in the same commit.
8. Review - Self-review the full diff before pushing (see §7). Inspect
   security impact, migrations, error handling, docs, and regression risk.
9. Report - Update issue status. Report completed, failed, blocked, and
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
- `docs/guides/SANDBOX-TOOLCHAINS.md` - issue-start service inventory, local/Docker-first setup, sandbox fallback, and evidence limits
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` - start-here for any UI change (tokens, components, surfaces, catalog)
- `docs/specs/DESIGN-SYSTEM_SPEC.md` - authoritative token/component/surface standard
- `docs/specs/COMPONENT-CATALOG.md` - generated inventory of what already exists

## 5. Documentation Synchronization (ADR-030)

Documentation is part of the Definition of Done. Before marking an issue Verified, confirm the Doc-Touch
Matrix rows for every subsystem touched are updated in the same commit:

- Database/migrations -> README.md, docs/architecture/DOMAIN-MAP.md, schema comments
- Auth/RBAC -> docs/domains/identity-auth.md, docs/security/SECURITY.md, README.md
- Booking/collaborators -> docs/domains/booking.md, docs/domains/collaborators.md, docs/specs/PAGES_SPEC.md
- Theming/slots/screens/design system -> docs/specs/DESIGN-SYSTEM_SPEC.md,
  docs/specs/COMPONENT-CATALOG.md, docs/specs/THEMING_SPEC.md,
  docs/specs/PAGES_SPEC.md, docs/planning/DESIGN-SYSTEM-AUDIT.md, docs/prompts/*
- Payments/checkout -> docs/domains/payments.md, docs/architecture/INTEGRATIONS.md
- LLM/AI -> docs/guides/LLM-PROVIDERS.md, .env.example, docs/domains/ai-deliverables.md
- Jobs/cron -> docs/guides/BACKGROUND-JOBS.md, docs/architecture/ARCHITECTURE.md
- Env/config -> .env.example, README.md, scripts/doctor.sh
- Local verification environment -> docs/guides/SANDBOX-TOOLCHAINS.md

## 6. Multi-Agent / Concurrent Task Isolation (ISS-112)

When more than one agent works at once, isolate git state with `git worktree`; never let two agents edit the
same working tree.

```bash
git worktree add ../com-issue-104 -b feat/issue-104-theming main
cd ../com-issue-104
# implement, run gates, commit, open a PR (or return a clean patch)
git worktree remove ../com-issue-104   # after merge
```

Rules:

- One worktree/branch per issue; branch from `main`; do not edit the primary tree while another agent runs.
- Do not assign the same files to two parallel agents (e.g. ISS-111 and ISS-112 both edit `AGENTS.md` and this
  file, so they must run sequentially).
- **Shared infrastructure:** all worktrees on one machine share Docker ports 5433/9002/1026 and Playwright port 3000. Concurrent edits, `typecheck`, `lint`, and `test:unit` are safe. `bash scripts/verify.sh` (integration +
  E2E) and any `npm run start`/dev server must be serialized: one worktree at a time.
- Clean up stale worktrees with `git worktree prune` and `git worktree remove`.

## 7. Batching and Pre-Push Review

Local review mistakes are cheaper than CI cycles. Batch work so one push carries
one review-clean change. This section names the required **batching**,
**pre-push claim verification**, **cheapest-gate selection**, **one push**, and
**one final check** discipline.

1. **Rebase first.** Before editing, branch from or rebase onto current `main`
   (or the declared base). A stale branch wastes the first review and hides
   conflicts.
2. **Batch the work.** Finish implementation, tests, docs, and self-review
   locally. Do not push or force-push after each small fix; accumulate fixes
   into the same local batch.
3. **Verify claims against the code (pre-push).** For docs/comments, every
   behavioral claim must name the code path that proves it: defaults,
   precedence, fallbacks, auth paths, and failure modes. Check blank, invalid,
   overridden, and unauthenticated cases. For code, list the edge cases and add
   or update tests before pushing.
4. **Run the cheapest gate that catches the mistake (local iteration).** Pick
   the smallest sufficient set; when a change spans categories, use the union
   (default to the stricter/larger path). **This table is the canonical
   gate-selection reference; other docs summarize and point here.**

   | Change kind (default = stricter when unsure)  | Minimum local iteration gate(s)                                                                                                                                                                                               | Notes                                                                                                     |
   | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
   | Docs/comments only                            | Relevant audit/check for the surface touched (for example `npm run audit:settings`, `npm run catalog:check`, `npm run theme:check`, `npm run format:check` when formatting applies); no full E2E                              | Every behavioral claim must be verified against the code path (rule 3).                                   |
   | Code (no runtime/integration behavior change) | `npm run typecheck`, `npm run lint`, and the affected unit tests                                                                                                                                                              | Add surface audits when the code touches an audited surface.                                              |
   | Runtime/integration behavior                  | The code gates above + `npm run test:integration` and the affected E2E                                                                                                                                                        | Real services/instances per `VERIFICATION-STANDARD.md`; no mock substitution for real-integration claims. |
   | Env/config or design-system / audited surface | Relevant audit/doctor/catalog/design-system/theme checks per AGENTS and the Doc-Touch Matrix (for example `npm run audit:settings`, `npm run catalog:check`, `npm run theme:check`, `npm run audit:design-system -- --error`) | Union with other rows as needed.                                                                          |
   | Mixed/unclear                                 | Union of applicable rows; default to the stricter/larger gate                                                                                                                                                                 | Never down-scope to “docs only” when code or behavior changed.                                            |

   In a **resource-capable environment** (cloud/agent runner, CI, devcontainer,
   or a machine with sufficient CPU/RAM/disk/network), install missing
   dependencies and run the required gates — do not skip because deps/tools are
   not preinstalled (see `docs/guides/SANDBOX-TOOLCHAINS.md`). Use the
   local/resource-depleted fallback only when the environment is actually
   constrained and the documented fallback cannot provide the required service.

5. **Self-review the commit.** Review `git diff main...HEAD` (or
   `<base>...HEAD`) as the reviewer: stale claims, missing edge cases, secrets,
   generated files, doc drift, and acceptance-criteria gaps. Fix everything in
   the same review-clean batch before pushing (prefer a single commit; do not
   push per fix).
6. **Push once when review-clean.** If CI or review finds something, fix the
   whole batch locally and push once more (one follow-up batch), not one push
   per finding.
7. **Check once at the end.** After the push, check CI/review status once when
   it completes; do not watch/poll in a push-fix-push loop per finding.

Never weaken or skip a gate to shorten the loop. Local iteration chooses the
_cheapest sufficient_ gate; completion still requires the full verification
suite once per review-clean batch (see `VERIFICATION-STANDARD.md`, §4 “Local
Iteration vs Completion”).
