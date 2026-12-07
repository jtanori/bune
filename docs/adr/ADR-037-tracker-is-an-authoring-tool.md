# ADR-037: The Tracker Is an Authoring Tool

- **Status**: **Accepted** (2026-12-06) — phases 1–2 executed the same day; specs are
  archived per-issue-closure (phase 3)
- **Date**: 2026-12-06
- **Issues**: #131 — tracker retirement (see `docs/planning/TRACKER-RETIREMENT-PLAN.md`)
- **Updates**: ADR-033 §1–2 (supersedes them), ADR-027 (confirms it)
- **Supersedes**: ADR-033 §1 "Issue lifecycle" and §2 "Tracker scope"

## Context

ADR-027 made GitHub Issues canonical. ADR-033 then went further: it made a
`- **Status**:` line inside `docs/planning/issues/*.md` the source of truth, with
two scripts reconciling the document to the issue.

That worked while the repo was being bootstrapped and twenty issues were being
planned in bulk. It stopped paying for itself once the backlog was twelve items
long. Measured on 2026-12-06:

- 1,128 lines of tracker scripts plus ~30 unit tests guarding them.
- 12 consecutive commits on tracker work, **zero** touching a runtime file.
- 63 specs, 9,368 lines, of which **41 belong to already-closed issues**.
- Four of those twelve commits existed only to correct status claims the previous
  commit had made.
- An entire cycle spent making a regex reject a malformed `Status` delimiter —
  to reconcile two copies of a status that should not exist twice.

ADR-033's own Consequences section anticipated the ceiling: _"a stale tracker must
not block a code merge"_, and freshness was never gated in CI. The authors knew it
could not be enforced. What was missing was the next step: if it cannot be
enforced and nothing depends on it, it does not need to exist.

## Decision

**The tracker is an authoring tool. GitHub Issues are the system of record.**

1. **One copy of every status.** An issue's state lives in the issue. There is no
   `Status:` line to reconcile, and therefore no reconciler.
2. **Specs are scratch.** A planning document may exist between "plan" and "file
   the issue." Once the issue is filed, the issue is the record. Spec files are
   not committed as a second copy.
3. **Nothing depends on a planning document.** No test, CI job, runtime path or
   release step may read `docs/planning/issues/`. If something needs to, it is
   depending on the wrong thing.
4. **Everything attaches to the issue**: the plan (`plan.md` template), the
   evidence, the review, the change request, the audit that spawned it.
5. **Planning tools are disposable.** A script that turns a plan into issues is
   run once and thrown away. If it grows a drift guard and a test suite, it has
   become a service, and a service is a commitment — treat that as a decision to
   be argued for, not a default.
6. **The standards are the durable artifact.** `EVIDENCE-STANDARD`,
   `VERIFICATION-STANDARD`, `COMPLETION-STANDARD`, `ISSUE-STANDARD` and the PR/issue
   templates stay. They outlived the machinery and were what actually caught
   defects.

## Consequences

- **Removed**: `sync-issue-state.ts`, `sync-issue-plans.ts`, their tests, the four
  `issues:*` npm scripts, and — eventually — `check-evidence-hygiene.ts` with the
  `reports/` tree.
- **Kept**: all process standards, the PR template, the issue templates, the
  component-catalog and theme generators (which gate _source_, not documents).
- **Accepted risk**: status will drift, and nothing will detect it automatically.
  This is the trade. The previous system drifted too, and cost 1,626 lines plus a
  standing obligation to notice it. A human reading the open-issue list is a lower
  cost than a service whose only output is "these two copies disagree."
- **Deleted work is recorded**: phase 2 deletions carry a comment pointing at this
  ADR, because the strongest force in an agent-driven repo is an agent finding
  half-removed machinery and helpfully rebuilding it.
- **No replacement is authorized.** A new issue-hygiene linter, label sync, status
  cache or dashboard is the same mistake renamed. It needs its own ADR.

## Alternatives considered

| Alternative                                             | Why rejected                                                                                                                                        |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep the tracker, get the parser right                  | The parsing defects were symptoms. Even a perfect reconciler keeps two copies of one truth.                                                         |
| Keep the tracker, run it only on demand                 | Still two copies, still needs maintenance between runs, and the last four commits show "on demand" becomes "every commit."                          |
| Keep specs as the record, drop GitHub issues            | Loses assignment, labels, linking, cross-references and the browser. GitHub is genuinely better at being a tracker than a directory of Markdown is. |
| Build a lighter replacement                             | Expressly forbidden by §Decision 5. The failure mode is substituting one maintained artifact for another.                                           |
| Delete the specs immediately, including open-issue ones | Violates the owner's constraint: nothing tied to an open issue is deleted. Retirement follows closure.                                              |
