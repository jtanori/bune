# Issue Standard

## 1. Required Fields

Every implementation issue must include:

- Title and unique identifier (for example AUTH-012)
- Problem or requirement statement
- Context and relevant spec or ADR references
- For UI work: reference `docs/specs/DESIGN-SYSTEM_SPEC.md` and
  `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`; name the closest existing component from
  `docs/specs/COMPONENT-CATALOG.md`; and state whether the issue reuses it, extends it, or creates a
  new one with a reason (design-system spec §4.10)
- If the UI issue changes the manifest or generated inventory, include `npm run catalog:build` and
  `npm run catalog:check` in the verification plan; the latter is Gate 2b in `scripts/verify.sh` and
  an explicit Gate 2c step in `.github/workflows/ci.yml`.

<!-- ISS-206 (#112) coordination: keep the shared issue/PR templates aligned with the authoritative
     design-system spec, generated catalog, and contributor guide. -->

- Scope and explicit out-of-scope items
- Dependencies (issues, services, credentials, decisions)
- Expected behavior
- Acceptance criteria (testable, numbered, for example AUTH-AC-04)
- Security considerations
- Test requirements (unit, integration, E2E as applicable)
- Verification instructions (exact commands, prerequisites, environment)
- Service/tooling plan, when applicable: app/browser, database, mail, storage,
  jobs or provider sandbox; ports, startup/health checks, and fidelity limits.
  Prefer usable local/Docker or real test services; if unavailable, consult
  `docs/guides/SANDBOX-TOOLCHAINS.md` for the sandbox fallback before declaring
  verification blocked. Record the actual service used in the evidence.
- Required evidence (what artifacts prove each criterion)
- Documentation updates required
- Completion checklist

Issues must be small enough to implement and verify independently
where practical.

**This standard is satisfied by the issue body.** A file under
`docs/planning/issues/` is optional and is scratch — a place to draft before
filing — not a second record. See
[ADR-037](../adr/ADR-037-tracker-is-an-authoring-tool.md): GitHub is the single
copy of record, so there is no `Status` line to reconcile and no reason to keep
a document in sync with its issue. Anything that must outlive the ticket (a
release decision, a security rationale) belongs in an ADR or `docs/operations/`,
not in a planning document that outlives nobody's attention.

### Linking and status

**There is no tracking line and no status line.** An issue's state is the issue's
state; a document does not mirror it. `- **GitHub**: #<n>` and `- **Status**: …`
existed to let two scripts reconcile a spec file with its issue, and both scripts
were retired on 2026-12-06 (ADR-037). If you are drafting a spec and feel you need
these lines, you are re-creating the retired system — put the content in the issue.

An epic is a parent issue whose body lists child issues as a checklist. It closes
when its children close, and it is never auto-closed by anything.

File issues with the templates in `.github/ISSUE_TEMPLATE/`:

| Template     | Use it for                                                           |
| ------------ | -------------------------------------------------------------------- |
| `feature.md` | a new capability; carries numbered acceptance criteria and scope     |
| `bug.md`     | a defect; carries reproduction and the command that verifies the fix |
| `epic.md`    | a delivery objective containing child issues                         |
| `plan.md`    | an analysis, audit result, or decision to be broken into issues      |

## Editing someone else's issue

An issue body accumulates history: the original finding, the decision, and what
happened. **Prefer a comment over a rewrite.**

- **When an issue closes**, post the resolution as a comment — it is append-only and
  leaves the finding intact. Replacing the body loses why the issue was opened.
- **When you disagree with an open issue's body**, comment with the disagreement and
  its evidence. A body edit is for the author or the owner, not for a reviewer.
- **When rewriting is genuinely right** (the issue describes the wrong problem), say
  in the new body what you replaced and why.

There is no drift guard anymore, which is exactly why this is a convention rather
than a script: nothing will stop you, so the only protection is the habit.

## How an issue closes

**Write `Closes #N` in the PR description.** GitHub closes #N the moment that PR
merges to `main`. There is no script, no scheduled job and no reconciliation step;
that keyword is the entire mechanism (ADR-037).

- One issue per line: `Closes #108`, `Closes #109`. A PR may close several.
- `Fixes` and `Resolves` work identically. GitHub accepts `close/closed`,
  `fix/fixed`, `resolve/resolved`.
- Use `Refs #N` for work that relates but does not finish — it links without
  closing anything.
- **Do not** write it inside an HTML comment, blockquote, or code fence. GitHub
  ignores keywords there. This is the single most common way an issue silently
  stays open after its work ships.

A CI job named `Issue linkage (PR only)` warns when a PR description contains no
closing keyword, and names any open issue the body references, so the omission is
visible before review rather than after the merge. It warns rather than blocks:
ADR-033 already settled that a stale issue is a hygiene problem, not a reason to
fail good code.

## Status and "Done"

An issue closes when its acceptance criteria are met and its evidence is attached.
Nothing infers that from a document, and nothing closes it automatically — the
merge does, through the keyword above.

**Do not close an issue whose evidence you cannot point at.** See
`VERIFICATION-STANDARD.md` for what counts and `EVIDENCE-STANDARD.md` for where it
lives. If a criterion was waived, the waiver is written in the issue — dated and
signed — and the issue says what is not covered.

Two failures this rule exists to catch, both from 2026-12-06: an issue marked done
with an unmet acceptance criterion, and one closed while its verification level
named a smoke test nobody had run. Neither was caught by tooling; both were caught
by reading the document against the evidence.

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
