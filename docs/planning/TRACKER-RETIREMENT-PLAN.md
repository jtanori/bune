# Plan: retire the issue tracker as a system of record

- **Status**: Executed — phases 1–3 shipped 2026-12-07 (commit `2e2cb7a`); phase 4 (evidence tree) deferred. ADR-037 is accepted.
- **Issue**: #131 — https://github.com/jtanori/com/issues/131
- **Date**: 2026-12-06
- **Supersedes (on acceptance)**: ADR-033 §2 ("Tracker scope") and §1's
  script-driven lifecycle
- **Related**: ADR-027, ADR-030, ADR-033

## 1. The decision

**The tracker is an authoring tool. GitHub Issues are the system of record.**

Read as a constraint rather than a slogan, this means:

- A spec exists only **between "plan" and "file the issue."** Once the issue
  exists, its content lives in the issue and the spec is scratch.
- **Nothing may depend on a spec.** No test, no CI gate, no status line, no
  release step.
- **Everything attaches to the issue** — the plan, the evidence, the review, the
  change request, the audit that spawned it. GitHub already does this.
- **There is exactly one copy of any status.** No copy means no reconciliation.
- A tool that turns a plan into issues is **run once and thrown away**, not
  maintained. If it needs a drift guard and a test suite, it is a service, and a
  service is a thing you have chosen to keep alive.

## 2. Why — the measured case

The trigger was a spending problem, not a philosophical one. On the branch that
produced this plan:

| Observation                             | Number                        |
| --------------------------------------- | ----------------------------- |
| Commits on the tracker branch           | 12                            |
| Commits that touched a runtime file     | **0**                         |
| Unit tests protecting tracker machinery | ~30 of 1,084                  |
| Tracker scripts                         | 1,128 lines                   |
| Specs                                   | 63 files, 9,368 lines, 660 KB |
| Checkbox lines across specs             | 527                           |
| Specs whose issue is already closed     | 41                            |
| Spec hits inside `src/` + `tests/`      | 0 reads, 191 citations        |

Four of the twelve commits existed to correct status claims that the previous
commit had made — `ISS-170`, `ISS-157` and `ISS-124` each needed a second pass
after the first was written. The document was being maintained for its own sake,
and the maintenance was generating work.

**The decisive evidence**: an entire cycle went into making a regex reject a
malformed `Status` delimiter — for a tool whose only job is reconciling two
copies of a status that should not exist twice. That is a self-inflicted problem
with a one-line fix (delete one of the copies), and it is the definition of the
failure mode this plan ends.

## 3. What already agrees

This plan is not a reversal so much as the completion of what the repo already
says:

- `PLANNING.md §1`: _"GitHub Issues and Milestones are the canonical tracker once
  the repository is created. Until then, issues live in `docs/planning/`."_ The
  mirroring was a **bootstrap step** for a repo that did not yet exist. The repo
  has existed for some time, and the step was never retired.
- `ADR-027`: canonical tracker is GitHub Issues.
- `ADR-033` §Consequences: _"a stale tracker must not block a code merge"_ — the
  authors already knew freshness could not be enforced, and chose not to.
- `ci.yml` and `verify.sh`: **nothing tracker-shaped is gated.** Verified by grep;
  no job runs `issues:state` or `issues:sync`.

So the tracker has no enforcement teeth, no release gate, and no dependency.
Retiring it costs nothing that CI currently protects.

## 4. What is kept

The value in this repository's process is the **standards**, not the tooling.
These stay, unchanged:

| Kept                                                             | Lines | Why                                                    |
| ---------------------------------------------------------------- | ----- | ------------------------------------------------------ |
| `docs/agent-workflow/EVIDENCE-STANDARD.md`                       | —     | The rule that caught `ISS-170` and `ISS-157`           |
| `docs/agent-workflow/VERIFICATION-STANDARD.md`                   | —     | What "verified" is allowed to mean                     |
| `docs/agent-workflow/COMPLETION-STANDARD.md`                     | —     | Definition of Done                                     |
| `docs/agent-workflow/ISSUE-STANDARD.md`                          | —     | Required fields; now satisfied by templates            |
| `.github/PULL_REQUEST_TEMPLATE.md`                               | —     | Evidence table + pre-merge checklist                   |
| `.github/ISSUE_TEMPLATE/{feature,bug,epic}.md`                   | 64    | Already contain AC IDs, scope, references              |
| ADR-033 §3–4                                                     | —     | Audit provenance and "unverified — access required"    |
| `scripts/generate-component-catalog.ts`, `generate-theme-css.ts` | —     | **Not tracker.** These protect source files; they stay |

**Correction to an earlier claim**: `scripts/check-evidence-hygiene.ts` is _not_
the evidence rule. It is a regex that scans `reports/*.md` for ANSI codes and
credential-shaped URLs. The rule is `EVIDENCE-STANDARD.md`. The linter is retired
in phase 4; the standard is not touched.

## 5. What is retired, and when

Ordering is driven by one rule from the owner: **nothing tied to an open issue is
deleted.** Retirement follows closure, not a calendar.

### Phase 0 — this document (now)

Plan written, issue filed, nothing deleted. Ships with PR #128.

### Phase 1 — stop creating new specs ✅ done

From the moment this is accepted:

- New work is a GitHub issue from `feature.md` / `bug.md` / `epic.md`. **No new
  spec under `docs/planning/issues/`.**
- A plan that must be formalized is a `plan.md` issue whose body is the plan,
  with child issues linked as a checklist. (Template to be added — see §6.)
- `ISSUE-STANDARD.md` §1 gains one line: _"This standard is satisfied by the
  issue body. A spec file is optional and is scratch, not a record."_

Cost: one habit. Nothing is deleted, so nothing can break.

### Phase 2 — retire the tooling ✅ done

Delete:

- `scripts/sync-issue-state.ts` (452 lines)
- `scripts/sync-issue-plans.ts` (524 lines)
- `tests/unit/sync-issue-state.test.ts`
- `tests/unit/sync-issue-plans.test.ts`
- `package.json` scripts `issues:state`, `issues:state:apply`, `issues:sync`,
  `issues:sync:apply`
- `ADR-033` §1–2, replaced by a new ADR in this phase

**Not phase 2**: `docs/planning/issues/` and `docs/planning/epics/` stay. They are
still referenced by open issues' descriptions and by `ISS-214`/`ISS-215`.

Gate: safe as soon as phase 1 is accepted, because **no test, CI job or runtime
path reads these scripts.** Verified. The only cost is that the open issues they
were reconciling become a manual concern, which is the point.

### Phase 3 — delete specs whose issues are closed ✅ done

For each spec whose issue is closed, **delete it**. The owner chose deletion over
archiving, so there is no `docs/planning/archive/`. Link repair happens first; a
spec is not removed while a live document still points at it.

Current state of the 66 specs:

|                                             | Count  |
| ------------------------------------------- | ------ |
| Stay in place — issue is open               | **25** |
| Archive now — issue closed or never existed | 41     |

The 25 that stay are: `EPIC-010` (#1), `ISS-127` (#54), `ISS-130` (#60),
`ISS-156` (#77), `ISS-158` (#79), `ISS-159` (#80), `ISS-160` (#81), `ISS-161`
(#82), `ISS-162` (#83), `ISS-163` (#84), `ISS-164` (#85), `ISS-166` (#87),
`ISS-200` (#106), `ISS-201` (#107), `ISS-202` (#108), `ISS-203` (#109),
`ISS-204` (#110), `ISS-205` (#111), `ISS-206` (#112), `ISS-207` (#113),
`ISS-208` (#114), `ISS-210` (#115), `ISS-213` (#125), `ISS-214` (#129),
`ISS-215` (#130).

**Not archived even though their issue is closed**, until the owner decides:

- `ISS-157` (#78) — issue closed, spec says `Verification`: a real contradiction.
- `ISS-170` — no issue exists and AC-05 is unmet; it needs an issue, not a move.

Gate: run the archive pass per-closure, not in bulk, so a spec never disappears
while somebody still needs it.

### Phase 4 — the evidence tree

`reports/*.md` + `check-evidence-hygiene.ts` (152 lines) are retired once evidence
can be attached to the issue or PR instead of a directory. This phase is
**last** and **optional**: it touches `ADR-030`'s Doc-Touch Matrix, which is a
separate decision. Nothing in phases 1–3 depends on it.

## 6. Templates to add

Small, and they replace the machinery:

1. **`plan.md`** — the one actually used by hand: _"here is an analysis; break it
   into issues."_ Body: context, evidence, proposed issues as a child checklist,
   explicit non-goals. This is what `ISS-214` and `ISS-215`-shaped findings
   should have been filed with.
2. **`config.yml`** — chooser wiring, `blank_issues_enabled: false`.
3. **`PULL_REQUEST_TEMPLATE.md`** — accept evidence as a PR comment or attachment,
   not only `reports/...`. Deferred to phase 4.

## 7. Non-goals

- **Do not build a replacement.** A 900-line issue-hygiene linter with labels,
  drift detection and a status cache is the same mistake with a new name. The
  successor to the tracker is GitHub plus a habit.
- **Do not migrate spec content into issues in bulk.** 41 of 63 specs belong to
  closed issues; there is nobody to read them.
- **Do not touch the component catalog or theme generators.** They are gates over
  source files, not over documents. Different thing, same word "check".
- **Do not automate issue closure.** The reason `Verification` was never auto-
  closed is sound and survives: evidence never becomes a script's opinion.

## 8. Risks

| Risk                                         | Mitigation                                                                                                                                                            |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status drifts once nothing reconciles it     | Accepted explicitly. A human notices, and the alternative was 1,626 lines that also needed watching. The README states the risk rather than hiding it.                |
| A future agent rebuilds the tracker          | This document + the new ADR state why it was removed. Deletions in phase 2 carry a comment pointing here.                                                             |
| Design reasoning is lost with the spec       | The owner chose deletion; git history (`2e2cb7a^`) retains every spec. Phase 3 is per-issue closure.                                                                   |
| `ISS-214`/`ISS-215` point at deleted code    | They are closed as won't-fix on acceptance, with this document cited — the fix for both is that the scripts are gone.                                                 |
| Two contradictions are masked by the cleanup | `ISS-157` (#78 closed, spec says `Verification`) and `ISS-170` (AC-05 unmet, no issue). Both are **excluded from the archive** and resolved before phase 3 completes. |

## 9. Open questions for the owner

1. **Archive or delete the 41?** **Answered: delete** (owner, 2026-12-06). Executed:
   41 specs removed plus the three epic files whose issues are closed or were never
   created. Before removing them, every inbound link was repointed — ADR-021,
   ADR-032, `DEPLOYMENT.md`, `LEGAL-COMPLIANCE.md`, `BASELINE.md`, `README.md`,
   `EPIC-010` and one test comment. What was worth keeping from those specs already
   lived in ADR-021 and ADR-032; `ISS-128`'s release reasoning **is** ADR-021's
   subject, so deleting the spec lost no decision.
2. **Do `ISS-214`/`ISS-215` get closed as won't-fix** at phase 2, or left to age?
   **Answered: close them.** Both describe defects in code phase 2 deletes. Blocked
   on the owner — issue writes return 403 in this environment (see §9a).
3. **Phase 4 (evidence tree) now or never?** It is independent; **deferred** until it
   hurts.

## 9a. Blocked on the owner: issue writes

The token in this environment **creates** an issue but returns
`403 Resource not accessible by integration` on any write to an existing one —
`gh issue close`, `edit`, `comment`, and the REST/GraphQL equivalents. Reads work;
PR create/edit works.

Two recommended closures therefore need an owner run:

```bash
gh issue close 129 --reason "not planned" -c "Resolved by removal: the sync scripts were deleted (ADR-037). Nothing remains to reconcile."
gh issue close 130 --reason "not planned" -c "Resolved by removal: sync-issue-plans.ts was deleted (ADR-037). The closed-issue defect is moot."
```

Both describe defects in code that no longer exists. The fix was deletion.

## 10. Sequence

```
Phase 0  this document + issue                    ← PR #128
Phase 1  stop creating specs; add plan.md         ← done
Phase 2  delete tooling + new ADR                 ← done (2e2cb7a)
Phase 3  delete specs on issue closure            ← done (2e2cb7a)
Phase 4  evidence tree                            ← deferred
```

> **Correction (2026-12-09).** The claim in §9.1 that every inbound link was
> repointed was not fully true: `EPICS.md` and ADR-032 still linked the deleted
> EPIC-012 file, which was an **active** epic (only #54 open), not a closed one.
> EPIC-012 was restored with a historical banner and current status; the live
> links now resolve. The 41 closed-issue specs remain deleted as recorded above.

Nothing in phases 1–2 depends on the design-system work (`ISS-202`), and
`ISS-202` should now come **before** phases 3–4. The next feature unit of work
is a feature, not the tracker.
