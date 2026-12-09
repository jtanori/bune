# ISS-166: Issue-state reconciliation (close what shipped, guard what drifted)

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.

- **Issue**: ISS-166
- **Status**: Ready (script implemented and unit-tested; the first `--apply` run still needs owner sign-off and is the only open criterion)
- **Epic**: `EPIC-013`
- **Priority**: P2 — `operations`, `tracker`
- **Subsystem**: new `scripts/sync-issue-state.ts`, `docs/planning/ISSUES.md`, GitHub issue state
- **GitHub**: #87 — https://github.com/jtanori/com/issues/87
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

- [x] Dry-run lists every spec with its GitHub number and a proposed action.
- [x] `--apply` closes only `Done` issues; `Verification` is reported, never closed.
  `scripts/sync-issue-state.ts` closes only `classification === "done"` and
  emits a `REVIEW` line for every `Verification` spec.
- [x] A test proves the parser handles the real status-line formats in `docs/planning/issues/`.
  `tests/unit/sync-issue-state.test.ts` replays the verbatim status lines from
  the specs (all `Done` variants, both `Verification` spellings, all four
  `Ready` shapes, missing) and pins that `Verification` outranks `Done` and
  that "not started … done" prose stays `open`.
- [ ] Owner approves the first `--apply` run.

Dry-run at `4f1e543` (the reconciliation #87 asked for): **zero** `Done` specs
remain open on GitHub — the drift #87 documented (#52, #53, #57, #59) was
already reconciled. The command still reports four `VERIFICATION`,
`ISS-124/128` (already closed) and the three open specs that must not be
auto-closed.

## Verification level

Unit + manual review of the first apply

## Tracker

ADR-037 retired `sync-issue-plans.ts`; the GitHub issue body is the system of record. This file is scratch and may be archived when the issue closes.

<!-- synced-by: sync-issue-plans -->
