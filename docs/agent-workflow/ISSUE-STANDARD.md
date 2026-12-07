# Issue Standard

## 1. Required Fields

Every implementation issue must include:

- Title and unique identifier (for example AUTH-012)
- Problem or requirement statement
- Context and relevant spec or ADR references
- For UI work: the closest existing component from `docs/specs/COMPONENT-CATALOG.md`, and whether the
  issue reuses it, extends it, or creates a new one with a stated reason (design-system spec §4.10)
- Scope and explicit out-of-scope items
- Dependencies (issues, services, credentials, decisions)
- Expected behavior
- Acceptance criteria (testable, numbered, for example AUTH-AC-04)
- Security considerations
- Test requirements (unit, integration, E2E as applicable)
- Verification instructions (exact commands, prerequisites, environment)
- Required evidence (what artifacts prove each criterion)
- Documentation updates required
- Completion checklist

Issues must be small enough to implement and verify independently
where practical.

**This standard is satisfied by the issue body.** A file under
`docs/planning/issues/` is optional and is scratch — a place to draft before
filing — not a second record. See
[ADR-034](../adr/ADR-034-tracker-is-an-authoring-tool.md): GitHub is the single
copy of record, so there is no `Status` line to reconcile and no reason to keep
a document in sync with its issue. Anything that must outlive the ticket (a
release decision, a security rationale) belongs in an ADR or `docs/operations/`,
not in a planning document that outlives nobody's attention.

### Tracking line

Every document that corresponds to a GitHub issue — a spec under
`docs/planning/issues/` **or** an epic under `docs/planning/epics/` — must carry
`- **GitHub**: #<n>`. `scripts/sync-issue-state.ts` walks both directories; an
open issue claimed by neither is reported as `UNTRACKED`, because a tracker that
stays silent about work it cannot see is how #118/#119 sat outside the plan, and
how #1 (EPIC-010) did too while its document existed one directory over.

Epics are tracked but **never auto-closed**: they contain work rather than being
a unit of shippable, verifiable work, so there is no evidence bundle for a human
to confirm. `sync-issue-state.ts` accepts their state but refuses to write it.

**Write the metadata line exactly as shown above.** The parsers in
`scripts/sync-issue-state.ts` and `scripts/sync-issue-plans.ts` accept three
tolerated variants, because live documents used them and were then misread for
days:

| Form                              | Accepted | Why it is tolerated                                                                                                   |
| --------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------- |
| `- **Status**: Done`              | yes      | the documented form                                                                                                   |
| `- **Status:** Done`              | yes      | colon inside the bold; `DB-001` wrote this and was read as `(missing)` — open work forever                            |
| `- **GitHub**: #125`              | yes      | the documented form                                                                                                   |
| `- **GitHub**: [#125](https://…)` | yes      | a markdown link; `ISS-213` wrote this and parsed as _unlinked_, so it was reported `UNTRACKED` while naming its issue |
| `- **GitHub**: #118 — https://…`  | yes      | a bare number with the URL appended                                                                                   |

Tolerance is a safety net, not a style. New documents use the documented forms;
the variants exist so a hand-written line cannot silently detach a document from
its issue.

**A Markdown link is read for its number, not its target.** `[#125](…)` yields
`125`; the URL is discarded and never compared to `#125` or to this repository.
A mismatched link (`[#125](…/issues/999)`) is therefore taken at its word, and
`--apply` would write to, or close, issue **125** in the configured repository.
The number is what binds; the link is display only. Use the bare `#<n>` form.

### Body sync (GitHub issue bodies)

`scripts/sync-issue-plans.ts` pushes a spec into its issue body and **refuses** to
overwrite a body it did not write (no `<!-- synced-by: sync-issue-plans -->`
marker). That guard is deliberate, and `--force` is not the routine fix.

**What the tool does today** — read it, do not assume a protection it lacks:

| Remote body             | State  | `--apply` behaviour                                                             |
| ----------------------- | ------ | ------------------------------------------------------------------------------- |
| has the sync marker     | any    | **overwritten**, without `--force` (`ISS-213`: 3,461b → 5,856b)                 |
| no marker, open issue   | open   | blocked; needs `--force`                                                        |
| no marker, closed issue | closed | blocked; needs `--force` — a **body write on a closed issue is still possible** |

**It does not check issue state.** A closed issue is not skipped, so a marked body
on a closed issue can still be rewritten by a plain `--apply`. Skipping closed
issues is planned in **ISS-215**, not implemented; do not rely on it until that
lands.

**A failed read no longer aborts the run, but it still fails it.** Targets are read
one at a time; if an issue cannot be fetched (deleted, transferred, no access), that
spec is named in a summary after the write loop — `N spec(s) could not be read and
were NOT synced` — the other targets are still pushed, and the process exits `1`.
Before this, one bad reference exited before any write, so `--all` silently did
nothing until the operator found and excluded it by hand. A non-zero exit now means
"incomplete", not necessarily "nothing happened": **read the summary before assuming
a re-run is safe.**

## Why a hand-written body is not drift, and what to do instead

- For a **closed** issue the remote body is the historical finding and the spec is
  the fix narrative. Replacing one destroys the evidence — post the resolution as a
  **comment** (`gh issue comment <n> --body-file <file>`), which is append-only.
- For an **open** hand-written issue the body may be better than the spec. Comment,
  don't replace, and only `--force` if you have read both and mean it.

Drift is a body that claims something the spec contradicts — not a body someone
wrote by hand.

**A `Status` line must not contain the word "verification"** unless the spec is
genuinely held for human confirmation. The classifier is a substring test, so a
`Done` line that merely cites an evidence file named `…-VERIFICATION.md` reads as
a hold. That is the intended trade — a false hold costs one glance, a false close
buries unconfirmed evidence — but word the line accordingly.

This collides with a naming convention, so write it the same way every time:

- **In the status line**, cite the run and the PR — `Done — shipped on `main`;
CI green on PR [#104](…) run [47605030803](…)`. Name no evidence file.
- **In the body**, open a `## Evidence` section and put the bundle path there:
  _"The evidence bundle is `reports/ISS-157-VERIFICATION.md`…"_. The classifier
  reads only the status line, so the path is safe one paragraph down.
- If a spec has no such section, add one. A `Done` spec whose evidence is not
  reachable from the body is a spec that cannot be checked.

Renaming the report to dodge the word is not a fix — `docs/operations/EVIDENCE.md`
sanctions the `-VERIFICATION` suffix, and the convention outranks the classifier.
ISS-157 (#78) was the last spec in the tree to violate this; it now complies.

## 2. Acceptance Criteria Rules

- Each criterion has a stable ID so evidence can trace to it.
- Criteria are defined BEFORE implementation.
- An agent must not redefine criteria after implementation. If a
  criterion is impossible or wrong, propose the change with a reason
  and update the issue transparently. Weakening a requirement silently
  and marking the issue complete is forbidden.

## 3. Lifecycle

- Backlog - identified but not ready
- Ready - requirements and dependencies are clear
- In progress - implementation has started
- In review - implementation and initial checks are complete
- Verification - required evidence is being collected
- Blocked - external dependency or unresolved problem (reason documented)
- Done - all acceptance and verification conditions passed with evidence

A feature that is implemented but not verified must not be marked Done.
It stays in Verification or moves to Blocked with the reason documented.
