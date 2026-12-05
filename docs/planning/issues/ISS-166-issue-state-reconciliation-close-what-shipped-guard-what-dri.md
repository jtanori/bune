# ISS-166: Issue-state reconciliation (close what shipped, guard what drifted)

- **Issue**: ISS-166
- **Status**: Ready (script design; `--apply` needs owner sign-off)
- **Epic**: `EPIC-013`
- **Priority**: P2 — `operations`, `tracker`
- **Subsystem**: new `scripts/sync-issue-state.ts`, `docs/planning/ISSUES.md`, GitHub issue state
- **GitHub**: — (not yet created; run `gh issue create` then paste the number here)
- **Source**: `docs/planning/GLOBAL-AUDIT.md` §17 / `docs/planning/BATCH-EXECUTION.md`

## Problem

Tracker drift found during the PR #72/#73 reviews (`BATCH-EXECUTION.md` §5). `sync-issue-plans.ts` is body-only **by design** ("Never touches issue state"), so specs that shipped stay open:

| GitHub | Spec says | Merge evidence |
|---|---|---|
| #53 ISS-126 | Verification — merged | PR #72 |
| #52 ISS-125 | Verification | PR #72 (supersedes) |
| #57 ISS-128 | Verification — `v0.1.1` released | tag `v0.1.1` |
| #59 ISS-129 | Done | PR #73 (already closed — good) |

Two side effects: the open list no longer means "unfinished work", and #53's
body still carries the owner's plaintext merge instruction.

## Scope

- `scripts/sync-issue-state.ts`: parse `- **Status**:` from each spec, print a plan (dry-run default), `--apply` to act.
- Actions: comment the current status line; close only `Done` specs; **never** auto-close `Verification` (a human confirms evidence first).
- Optional `--strip-owner-instructions`: replace quoted owner directives in a body with a pointer to the spec section that records them.
- Do not fold this into `sync-issue-plans.ts` — keep the body-sync drift guard untouched.

## Acceptance criteria

- [ ] Dry-run lists every spec with its GitHub number and a proposed action.
- [ ] `--apply` closes only `Done` issues; `Verification` is reported, never closed.
- [ ] A test proves the parser handles the real status-line formats in `docs/planning/issues/`.
- [ ] Owner approves the first `--apply` run.

## Verification level

Unit + manual review of the first apply

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field.
2. `npx tsx scripts/sync-issue-plans.ts ISS-166 --dry-run` → review.
3. `--apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
