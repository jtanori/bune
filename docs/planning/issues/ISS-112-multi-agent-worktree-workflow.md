# ISS-112: Standardize Multi-Agent Worktree Workflow for Parallel Development

- **Status**: Done
- **Epic**: `EPIC-010`
- **Priority**: P3 (Low)
- **Labels**: `agent-workflow`, `git`, `developer-experience`

## Problem
When delegating tasks to multiple AI coding agents concurrently (e.g., one doing frontend theming, one doing database schema changes), having them operate in the exact same working directory leads to merge conflicts, uncommitted file clobbering, and broken test states.

## Scope
1. Update `docs/agent-workflow/WORKFLOW.md` and `AGENTS.md` to mandate isolated environments for concurrent tasks.
2. Document the `git worktree` pattern:
   ~~~bash
   # Example for an agent tackling ISS-104
   git worktree add ../com-issue-104 -b feat/issue-104-theming
   cd ../com-issue-104
   ~~~
3. Explicitly state that the agent must finish its task, run `npm run verify`, and submit a Pull Request (or provide a clean patch) before the main workspace is altered.
4. Include rules for cleaning up stale worktrees after a task is merged (`git worktree remove ../com-issue-104`).

## Value vs Cost
- **Value**: Very High. Allows safe, parallelized agent delegation without workspace corruption.
- **Cost**: Low. Purely documentation and behavioral instruction for the agents.

## Acceptance Criteria
- [x] `docs/agent-workflow/WORKFLOW.md` contains a dedicated "Multi-Agent / Concurrent Task" section prescribing `git worktree`.
- [x] `AGENTS.md` references the worktree requirement when multiple agents are instructed to work in parallel.

## Audit & Evidence — 2026-12-03 (tracker reconciliation)

Status corrected Open → Done; the file was stale (EPIC-010 checklist already marked this `[x]`).

Environment: Arena sandbox. Static (doc inspection) verification only.

Results:
- AC1: PASS — `docs/agent-workflow/WORKFLOW.md` §6 "Multi-Agent / Concurrent Task Isolation
  (ISS-112)" (lines 73-92) prescribes `git worktree` with commands, one-worktree-per-issue
  rule, shared Docker/Playwright port serialization (5433/9002/1026), verify.sh serialization,
  and stale-worktree cleanup (`git worktree prune` / `remove`).
- AC2: PASS — `AGENTS.md` (Always section) mandates isolated `git worktree` directories per
  WORKFLOW.md §6 for concurrent agents, including serializing `bash scripts/verify.sh`.

Limitations:
- None. Documentation-only issue; verified by direct inspection on 2026-12-03.
