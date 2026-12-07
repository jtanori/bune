# GitHub issue sync — HISTORICAL, not a task list

> **Superseded on 2026-12-06 by ADR-037.** `sync-issue-plans.ts` was deleted, so the
> commands below do not exist. This file is kept because it records a real constraint
> that shaped several issues: the token used in that environment could create issues
> but not edit or comment on them. Nothing here is outstanding work — file issues and
> write to them with a properly scoped token, or ask the owner.

Status at the time: **blocked in this environment.** `scripts/sync-issue-plans.ts --apply`
returns `HTTP 403 Resource not accessible by integration` on
`PATCH /repos/jtanori/com/issues/{n}`, and both `gh issue comment/close` and the
GraphQL equivalents return `FORBIDDEN`. Reads work, `pull`/`push`/`admin` are
granted on the repository, and PRs can be created — only issue _writes_ are
denied by the token.

This is the failure already documented in
[`docs/operations/SETUP.md`](../../operations/SETUP.md) §"Status of the
docs-to-issues sync". The spec files remain the canonical record until someone
with a properly-scoped token runs the commands below.

**Do not work around it** by editing issue bodies by hand: `sync-issue-plans.ts`
guards drift with a marker, and a hand edit desynchronises the guard.

## Prepared 2026-12-06 (PR #117)

| Issue        | Spec change it publishes                                                          | Proposed action                                                                                                 |
| ------------ | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| #88 ISS-167  | Status → `Verification`; acceptance criteria ticked with the implementation notes | **Comment + keep open** — needs one Gate-6 run with Mailpit up, and ADR-033 forbids auto-closing `Verification` |
| #86 ISS-165  | Status → `Verification`; new "Implementation (this change)" section               | **Comment + keep open** — the reviewer confirms the standard                                                    |
| #87 ISS-166  | Status → `Ready (… only open criterion is owner sign-off)`                        | **Comment** — nothing to close until the owner approves the first `--apply`                                     |
| #54 ISS-127  | Status → `Partially implemented`; per-phase re-baseline table                     | **Comment** — Phase C shipped as ISS-167; A/B/D remain                                                          |
| #60 ISS-130  | Status line evidence-accurate (merged PR #76)                                     | **Comment**, then close by hand once the downstream upgrade run is confirmed                                    |
| #80 ISS-159  | Reconciliation section (no change; still blocked)                                 | **Comment only**                                                                                                |
| #85 ISS-164  | _(no spec change made — needs the incidents dir + infra)_                         | **Comment**: runbook exists, `docs/operations/incidents/` does not                                              |
| #16 EPIC-011 | Marked superseded by the storefront epic                                          | **Close as superseded**                                                                                         |
| #20 ISS-118  | Superseded by the release workflow                                                | **Close as superseded** (link `reports/V0.1.2-RELEASE-PLAN.md`)                                                 |
| #78 ISS-157  | Merged on `main` as `a9c62eb` (PR #104) while this branch was open                | **Close by hand** — the merge, not this PR, resolved it                                                         |

## Runbook

```bash
# 1. Publish the spec bodies (bodies only; never touches state).
npx tsx scripts/sync-issue-plans.ts ISS-167 ISS-165 ISS-166 ISS-127 ISS-130 ISS-159 --apply

# 2. Verify the tracker agrees with the specs (dry-run first).
npm run issues:state

# 3. Close only what this PR actually finished. Nothing here is `Done`, so the
#    expected output is zero CLOSE lines — that is the correct result, not a
#    no-op failure.
npm run issues:state:apply

# 4. The two superseded handles need a human decision, not a script:
gh issue close 16 -c "Superseded by docs/planning/epics/EPIC-011-storefront-polish-and-release.md (see docs/planning/OPEN-ISSUE-TRIAGE-2026-12-06.md)."
gh issue close 20 -c "Superseded by .github/workflows/release.yml; v0.1.1 shipped and v0.1.2 has a plan at reports/V0.1.2-RELEASE-PLAN.md."
```

## Verification after the run

```bash
gh issue list --state open --limit 100 --json number,title \
  --jq '.[] | "\(.number)\t\(.title)"'
```

Expected open set afterwards: #1, #16→closed, #20→closed, #54, #60, #77–#85,
#86, #87, #88, plus the `ISS-2XX` block (#106–#115) owned by the parallel agent.
Everything closed must have a linked evidence bundle.
