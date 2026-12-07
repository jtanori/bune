# ADR-033: Issue Lifecycle, Tracker Scope, and Audit Provenance

- **Status**: Accepted — **§1 (Issue lifecycle) and §2 (Tracker scope) are superseded by [ADR-037](./ADR-037-tracker-is-an-authoring-tool.md)**, which retires the script-driven reconciliation in favour of GitHub as the single copy of record. §3–4 (audit provenance, and what an audit may not claim) remain in force and are unaffected.
- **Date**: 2026-12-05
- **Issues**: ISS-166, ISS-111, ISS-166 (tracker), `AUDIT-PROCEDURE.md`
- **Updates**: ADR-027 (agent planning/issue management), ADR-030 (documentation
  sync — this ADR extends its Definition of Done to the tracker)
- **Supersedes**: nothing

## Context

ADR-027 made GitHub Issues the canonical tracker and defined the operating
procedure (Understand → Inspect → Plan → Baseline → Implement → Verify →
Review → Report). Two gaps surfaced during the December 2026 audit cycle:

1. **The tracker drifted from the specs.** `scripts/sync-issue-plans.ts` is
   body-only _by design_ ("Never touches issue state"). Correct and safe, but
   nothing closed a shipped issue: at `befd513`, #52 (ISS-125), #53 (ISS-126)
   and #57 (ISS-128) were open with implementations merged and `v0.1.1`
   released. The open list stopped meaning "unfinished work", and #53's body
   still carried a verbatim owner instruction that had already been actioned.
2. **Audits had no provenance rule.** Four audits were produced in one session
   with findings cross-referenced by ad-hoc IDs. Nothing defined which document
   owns a finding, how a later audit references it, or when a re-verification
   must be written down. That is how the same gap gets filed twice at two
   different severities.

## Decision

### 1. Issue lifecycle (closes the ADR-027 gap)

A spec's `- **Status**:` line is the source of truth. Two scripts, one per
concern, both dry-run by default:

| Script                        | Touches                        | Never touches           |
| ----------------------------- | ------------------------------ | ----------------------- |
| `scripts/sync-issue-plans.ts` | issue **body** (drift-guarded) | state, labels, comments |
| `scripts/sync-issue-state.ts` | issue **state** (close)        | body, labels            |

Rules:

- **`Done` closes automatically** (`sync-issue-state.ts --apply`), with a
  comment naming the spec file and status.
- **`Verification` is never auto-closed.** It is reported as `REVIEW`; a human
  confirms the evidence bundle and closes with a link.
- A PR that resolves a spec must, **in the same PR**, (a) update the spec's
  `Status`, (b) update the owning Epic's child table, and (c) after merge, run
  `sync-issue-plans.ts <id> --apply` then `sync-issue-state.ts <id> --apply`.
  This is part of the Definition of Done, alongside ADR-030's Doc-Touch Matrix.

### 2. Tracker scope

- GitHub Issues/Milestones remain canonical (ADR-027 unchanged).
- `docs/planning/issues/*.md` is the **spec of record**: implementation detail,
  evidence links, and the rationale a reviewer needs. The issue body is the
  published projection.
- **One spec file per `ISS-` number.** Numbers are allocated in blocks and never
  reused; a re-plan renumbers forward only (see `ISSUES.md`). Document-internal
  IDs (`C-01`, `U-C01`, `F-C01`, `G-###`) are stable forever and must be quoted
  in commits and PRs, because `ISS-` handles can move.

### 3. Audit provenance

- The first audit to file an ID **owns** it. Later audits reference it; they do
  not restate it.
- New evidence → dated `> Addendum` **in the owning document**, plus a pointer
  from the newer finding (bidirectional).
- When code changes resolve a finding, **mark it addressed with the commit** —
  never delete it. The history is the evidence that the audit worked.
- Every audit ends with a **Strengths** section (what not to break) and an
  **Evidence index** (the exact commands). An audit without commands is an
  opinion.
- Re-verification after a merge is a **delta procedure**, not a new audit:
  `AUDIT-PROCEDURE.md` §3.
- Corrections are visible: a retracted finding stays in the document marked
  `Retracted on verification`, with the reason.

### 4. What an audit may not claim

An audit must never mark a check as passed because it could not be run. Missing
credentials, absent infrastructure or a 403 become **"unverified — access
required"**, naming what would verify it. This is the audit equivalent of
ADR-028's "no mock substitution for real infrastructure claims".

## Consequences

- The open-issue list regains a single meaning: _work that is not finished_.
- Closing becomes mechanical for `Done`, and explicitly human for `Verification`
  — evidence never becomes a script's opinion.
- Audits stay comparable across sessions: same format, stable IDs, visible
  corrections, and a delta procedure instead of re-auditing from scratch.
- Cost: two scripts instead of one, and a PR checklist item that can be missed
  — mitigated by `sync-issue-state.ts` reporting drift on demand rather than
  enforcing it in CI (a stale tracker must not block a code merge).

## Alternatives considered

| Alternative                                   | Why rejected                                                                                                                         |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Fold state changes into `sync-issue-plans.ts` | The body sync's drift guard is deliberately conservative; adding state mutation would make one `--apply` do two irreversible things. |
| Auto-close `Verification` after N days        | Turns a human evidence check into a timer; the exact failure mode this ADR exists to prevent.                                        |
| One audit document per session                | Loses cross-references; the second session re-files what the first already found.                                                    |
| Enforce tracker freshness in CI               | A stale issue body is a hygiene problem, not a release blocker; it would teach people to bypass CI.                                  |
