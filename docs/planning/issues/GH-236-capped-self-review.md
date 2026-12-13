# GH-236 — Capped self-review pass — implementation plan

- **Issue:** [#236](https://github.com/jtanori/com/issues/236)
- **Status:** Decided — ready for implementation
- **Scope:** `docs/agent-workflow/`, `AGENTS.md`, `WORKFLOW.md`,
  `VERIFICATION-STANDARD.md`, the PR template, and the ADR-030
  documentation-sync record.
- **Not in scope:** a Stop hook, a new dependency, a subagent framework, a
  repo-wide formatting cleanup (#232), or a rewrite of `AGENTS.md`.
- **Open questions:** none; the six review questions are resolved in §13.

## 1. Recommendation

Adopt a **risk-tiered, capped, fresh-context self-review** and document it in a
new `docs/agent-workflow/SELF-REVIEW.md`. Do **not** add a Stop hook or a
generic leftover-scan gate in this batch.

The repo already enforces the proposal's "done" rules harder than the source
guidance:

| Proposal                                  | Existing coverage                                  | Decision                                                            |
| ----------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------------- |
| Run gates in-session                      | `AGENTS.md` Always; `VERIFICATION-STANDARD.md` §4  | Keep; link the new checklist                                        |
| Never claim verification without evidence | `EVIDENCE-STANDARD.md`; `VERIFICATION-STANDARD.md` | Keep; SR-5 makes the reconciliation explicit                        |
| Report blocked/unverified honestly        | Status vocabulary; `WORKFLOW.md` §3                | Keep                                                                |
| Read every edited file end-to-end         | Not stated                                         | **Adopt as SR-1** with generated-file exceptions                    |
| Leftover scan                             | Partial log hygiene; no generic dead-code sweep    | **Adopt as SR-3**, manual and diff-scoped; no new script            |
| Confirm diff matches intent               | Implied by step 8                                  | **Adopt as SR-2** with an AC→file:line map                          |
| Adversarial reviewer prompt               | None                                               | **Adopt as SR-4**                                                   |
| Fresh-context, read-only reviewer         | None                                               | **Adopt as a practice**; human PR review is the fallback (§4.9)     |
| Iteration cap                             | None                                               | **Adopt as SR-6**, three reviewer invocations, pre-push only        |
| Automatic Stop hook                       | CI already gates                                   | **Reject**; explain why in `SELF-REVIEW.md`                         |
| Pre-push hook                             | None                                               | **Do not adopt now**; record the only acceptable shape if revisited |

## 2. What "capped" means (and does not mean)

The cap is **three pre-push reviewer invocations**.

A **cycle is one complete reviewer pass over the current diff, followed by triage
of every finding**. The initial pass counts. Re-reading a fix to confirm it
landed is not a cycle; invoking the reviewer again is. Three is a ceiling, not a
target: a clean first pass stops the process.

The cap is not a cap on CI cycles and it is not permission to merge a known
blocker.

Severity policy:

| Severity    | Required action                                                                                                   |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| Blocker     | Fix before pushing. If still unresolved after 3 cycles, keep the PR draft/`Blocked`; do not merge.                |
| Major       | Fix, or record owner sign-off and a follow-up issue in the PR. Do not bury it in "known issues" without an owner. |
| Minor / nit | May be fixed or listed under **Known issues / unverified** in the PR.                                             |

After the third pass, triage what remains: blockers keep the PR draft/`Blocked`;
majors are fixed or owner-signed with a follow-up issue; minors/nits may be
listed. Do not describe a remaining blocker as a known issue.

The pre-push cap and the repo's post-push rule are different clocks:

- **Pre-push:** up to three reviewer passes plus triage, then stop and document.
- **Post-push:** push once when review-clean; if CI/review finds something, fix
  the whole batch and push once more, then check status once. See
  `WORKFLOW.md` §7.

This distinction must be stated in `SELF-REVIEW.md` so the two rules do not read
as contradictory.

## 3. Risk tiers

Tiers are defined by **what the change does**, not by which directory it touches.

| Tier      | Trigger                                                                                                                                                                     | Required rules                                                              |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| **Full**  | Changes what executes or what is stored: runtime code, auth/RBAC, money/checkout, migrations/schema, env/config, jobs/storage, a new dependency; or any large or mixed diff | SR-1…SR-7, including the adversarial pass                                   |
| **Light** | Docs/comments only; generated-file regeneration; test-only changes that do not change production code                                                                       | SR-1 (or generator+diff), SR-2, SR-3, SR-5, SR-7; adversarial pass optional |

Light-tier carve-outs inside `src/`: a comment/docstring-only edit and a
compiler-verified mechanical rename qualify only after `typecheck`, `lint`, and
the affected tests pass; state that evidence in the packet. A test file that
changes only assertions for unchanged behavior is light. A test change that
reveals or requires a production fix makes the whole batch full.

**When in doubt, escalate.** Any diff that touches a full-tier area is full
regardless of line count. The reviewer may escalate a light change to full. The
author records the tier and why in the PR. Line counts are a hint, not a gate.

## 4. `docs/agent-workflow/SELF-REVIEW.md` — content outline

Keep this file an **operating checklist**, not a second copy of the evidence or
verification standards. Link to them. Proposed sections:

### 4.1 When to use it

- Before the pre-push review in `WORKFLOW.md` §1 step 8.
- Full tier for behavior/security/config/migrations; light tier for docs/tests.
- One review per review-clean batch, not after every edit.

### 4.2 SR-1 — Whole-file read

- Read every **hand-edited** file end-to-end after the last edit.
- Generated files (`docs/specs/COMPONENT-CATALOG.md`, `drizzle/meta/*.json`,
  generated snapshots): inspect the generator and the diff, not the whole
  artifact.
- Binary/lockfiles: inspect the diff and the dependency change; do not pretend to
  read the whole file.
- The goal is to catch stale imports, half-applied edits, and comments that no
  longer match the code.

### 4.3 SR-2 — Intent check

- Restate each acceptance criterion from the issue in one line.
- Map it to the file/line, test, or evidence that satisfies it.
- An unmapped criterion is either missing or out of scope; state which.
- For docs/comments, verify every behavioral claim against the code path:
  defaults, precedence, fallbacks, auth paths, failure modes, and blank/invalid/
  overridden/unauthenticated cases (this is `WORKFLOW.md` §7 rule 3, not a new
  rule).

### 4.4 SR-3 — Leftover sweep

- Diff-scoped search for `console.log`, `debugger`, `TODO`, `FIXME`, `XXX`,
  commented-out code, temporary feature flags, and debug-only branches.
- Suggested command (review every hit; do not auto-fail):
  `git diff --unified=0 <base>...HEAD | grep -nE '^\+.*(console\.(log|debug)|debugger|TODO|FIXME|XXX)'`
- Exclusions: intentional output in `scripts/`, test diagnostics, generated
  files, and documented examples. Record the exception, not a silent skip.
- No new generic script in this batch. If automation is later justified, it must
  be a tracked `scripts/` entry with path allowlists and diff scoping — not a
  `.git/hooks` Stop/pre-push hook.

### 4.5 SR-4 — Adversarial pass

- Use the prompt in §5 in a **fresh context**: a second agent/subagent, a new
  session, or a human. If none is available, use the fallback in §4.9.
- Give the reviewer the **review packet** in §6. Do not give it the author's
  conclusion.
- Tell it not to edit files. This is an instruction, not a technical guarantee;
  the author applies every fix.
- The reviewer reports findings with severity, `file:line`, the concrete failure
  (`input -> wrong outcome`), and the smallest fix. It then reports coverage as
  **one line** — `Checked, no findings: <areas>.` — and ends with an explicit
  `Could not verify: ...` list. Silence is not a finding; a paragraph per area is
  not required.
- The area list is tier-dependent (§5): light covers docs/behavior drift, scope,
  and evidence; full covers all nine areas.
- The author records a triage outcome for every finding: `fixed`, `deferred`
  (reason/owner), or `rejected` (evidence). A rejection is not an argument; it
  points at code, a test, or a standard.

### 4.6 SR-5 — Evidence reconciliation

- Every gate claimed in the report has an exact command and captured output, or
  a CI run link/check name.
- A gate not run is `unverified`, not "passing". The reason names the guide
  consulted (`docs/guides/SANDBOX-TOOLCHAINS.md`) and why its fallback did not
  apply — or points at the CI run that covers it.
- Do not claim a full-suite result from a partial command.
- Docs/comments-only batches use the carve-out in `VERIFICATION-STANDARD.md` §4:
  run the relevant checks from `WORKFLOW.md` §7 rule 4 and name the service gates
  skipped because the change has no runtime behavior.
- Link `EVIDENCE-STANDARD.md`; do not duplicate its record template.
- The report states the environment: local Docker, sandbox fallback, or CI.

### 4.7 SR-6 — Iteration cap

- At most three pre-push reviewer invocations. One invocation is one cycle: a
  full pass plus triage (§2).
- After three, stop. Fix blockers; fix or owner-sign majors; list minors/nits in
  the PR's **Known issues / unverified** section.
- If a blocker remains, the PR stays draft or `Blocked`; it does not merge with a
  "known issue" label.
- The cap does not authorize a post-push fix/push loop; that remains
  `WORKFLOW.md` §7 rule 6.

### 4.8 SR-7 — Scope discipline

- Revert unrelated reformatting, drive-by refactors, and dependency changes.
- Generated artifacts come from their generator, not hand-editing.
- A behavior change and a formatting change do not share a PR unless the
  formatting is required by the behavior change (for example a renamed symbol).
- If a separate cleanup is needed, file or reference the issue.

### 4.9 SR-4 fallback — no fresh context available

- The fresh-context pass is a process control, not a verification claim; its
  absence downgrades the **review record**, not the change's status.
- Fallback order: fresh subagent/session -> human reviewer -> author second pass
  after a break. Record which rung was used.
- **Light change:** the normal human PR review is sufficient. Record
  `fresh-context pass: not run` in the packet, plus which substitute was used
  (human PR review or an author second pass).
- **Full change:** the required independent review is the PR review (human or
  bot) before merge. If the pre-push pass was skipped, say so; never claim a
  fresh-context pass that did not happen.
- Never set `Implemented (unverified)` solely because the reviewer was
  unavailable; status reflects gates run.

## 5. Reviewer prompt (copy-pasteable)

> Assume this change contains subtle bugs, incorrect assumptions, security
> issues, race conditions, missing edge cases, and claims that do not match the
> code. Your job is to find them. Do not defend the implementation and do not
> compliment it.
>
> You have the diff, the issue's acceptance criteria, the changed-file list, the
> gate evidence, and read-only access to the repository. Do not edit files.
>
> For each finding give:
>
> - severity: blocker / major / minor / nit;
> - `file:line`;
> - what is wrong;
> - the concrete failure: input -> wrong outcome;
> - the smallest fix.
>
> Check these areas explicitly:
>
> - **Light tier** (docs/comments, generated files, test-only): docs/behavior
>   drift, scope discipline, evidence and status claims.
> - **Full tier** (runtime code, auth/RBAC, money, migrations, env/config,
>   jobs/storage, dependencies): correctness; edge cases (blank/invalid/empty/
>   overridden/unauthenticated); authorization and data exposure; concurrency and
>   transaction boundaries; error handling and failure modes; migrations and
>   rollback; docs/behavior drift; generated files; unrelated scope.
>
> Do not echo secret values; cite `file:line` and describe the issue.
>
> Report coverage as one line — `Checked, no findings: <areas>.` — then the
> findings. Silence is not a finding. End with `Could not verify: ...`.

## 6. Review packet

The author prepares a compact packet; the reviewer should not need the author's
chat history.

- Issue number, title, and acceptance criteria (IDs preserved).
- Base and head commit SHAs; `git diff --stat`; the full diff.
- Changed-file list, marking generated/binary/lockfiles.
- Chosen tier (full/light) and why.
- Fresh-context reviewer used, or the fallback substitution recorded (§4.9).
- Gate evidence: exact commands and outputs, or CI run links; explicitly list
  gates not run and why.
- Relevant standards: `AGENTS.md`, `WORKFLOW.md` §7, `VERIFICATION-STANDARD.md`,
  `EVIDENCE-STANDARD.md`, and the domain spec for the touched subsystem.
- Known out-of-scope items and any pre-existing failures from the baseline.
- Do **not** include the author's self-assessment of whether the change is good.

## 7. Exact file changes

### 7.1 New `docs/agent-workflow/SELF-REVIEW.md`

Use the outline in §4–§6. Keep it under roughly 150 lines; link out instead of
restating standards.

### 7.2 `docs/agent-workflow/WORKFLOW.md`

- §1 step 8: replace the one-line self-review with:
  “Self-review the full diff using `SELF-REVIEW.md` (risk tier, whole-file read,
  AC map, leftover sweep, fresh-context adversarial pass, evidence
  reconciliation, three-invocation cap).”
- §4 Reference Docs: add `SELF-REVIEW.md`.
- §7 rule 5: link to `SELF-REVIEW.md` and state that the three-invocation cap is
  pre-push, distinct from the one-follow-up-batch post-push rule.
- §5 documentation-sync list: add “Agent workflow -> `SELF-REVIEW.md`,
  `WORKFLOW.md`, `AGENTS.md`, `VERIFICATION-STANDARD.md`”.

### 7.3 `AGENTS.md`

- Add one **Always** bullet:
  “Run the capped self-review in `docs/agent-workflow/SELF-REVIEW.md` before
  pushing (tier, whole-file read, AC map, leftover sweep, adversarial pass,
  evidence reconciliation, three reviewer invocations). Every claimed gate has
  captured output or a CI run link; an unrun gate is `unverified` and names the
  guide/fallback consulted. Blockers are fixed or the PR stays draft/`Blocked`.”
- Add the docs-only sentence to the `npm run verify` bullet: “Docs/comments-only
  batches run the relevant checks in `WORKFLOW.md` §7 rule 4 and name the service
  gates they skipped because the change has no runtime behavior; code and
  behavior changes still run the full suite once.”
- Add an **Agent workflow** row to the ADR-030 Doc-Touch Matrix:
  `docs/agent-workflow/*`, `AGENTS.md` → `docs/agent-workflow/SELF-REVIEW.md`,
  `docs/agent-workflow/WORKFLOW.md`, `docs/agent-workflow/VERIFICATION-STANDARD.md`,
  and the links in `AGENTS.md`.
- Do not paste the full SR list into `AGENTS.md`; keep the single link.

### 7.4 `docs/adr/ADR-030-continuous-documentation-sync.md`

Add a dated addendum (do not rewrite the accepted decision):

> **Addendum (2026-12-11, #236):** Agent-workflow documentation is a tracked
> subsystem. Changes to `docs/agent-workflow/*` or the workflow links in
> `AGENTS.md` update `docs/agent-workflow/SELF-REVIEW.md` and keep the
> `WORKFLOW.md`/`AGENTS.md` links synchronized.

### 7.5 `.github/PULL_REQUEST_TEMPLATE.md`

Add a **Known issues / unverified** section after the verification table. It is
always present; write `None.` under a label when there is nothing to declare, so
a missing section cannot be confused with a clean one.

```md
## Known issues / unverified

**Deferred findings**

<!-- Findings deferred after the self-review cap, with owner/follow-up. Blockers
     do not belong here; they keep the PR draft/Blocked. -->

**Gates not run**

<!-- Service gates skipped and why; `None.` if every gate ran. -->
```

This makes SR-5 and SR-6 visible in the artifact reviewers actually read.

### 7.6 `docs/agent-workflow/VERIFICATION-STANDARD.md`

Add one clarifying sentence in §4 (“Local Iteration vs Completion”), not a new
gate:

> A docs/comments-only batch completes when the relevant checks in
> `WORKFLOW.md` §7 rule 4 pass and the report names any service gates it skipped
> because the change has no runtime behavior. Code and behavior changes still
> run the full suite once per review-clean batch.

### 7.7 `README.md`

Only if a hook is adopted. This plan does **not** adopt one, so no README change.

## 8. Contradictions and gaps — resolution

Each item below is decided; the implementation encodes the resolution and
`SELF-REVIEW.md` cites it rather than re-litigating it.

1. **Docs-only vs full verify.** Decided: one sentence in
   `VERIFICATION-STANDARD.md` §4 and the `AGENTS.md` verify bullet. Code/behavior
   changes run the full suite once; docs/comments-only changes run the relevant
   checks from `WORKFLOW.md` §7 rule 4 and name the service gates they skipped.
   No service gate is weakened for a change that has runtime behavior.
2. **Pre-push cap vs post-push one-push rule.** Decided: §2 states both clocks.
   The cap is three pre-push reviewer invocations; the post-push rule remains
   fix-the-batch, push once, check once.
3. **"Open the PR with known issues" vs "never present unverified work as
   complete."** Decided: blockers keep the PR draft/`Blocked`; only majors with
   an owner plus a follow-up issue, and minors/nits, may be listed.
4. **"Read-only reviewer" is not enforceable.** Decided: stated as an
   instruction and a practice; the author applies every fix. No sandbox claim.
5. **Fresh context availability.** Decided: fallback ladder in §4.9. A human PR
   review is sufficient for light changes; for full changes the PR review is the
   required independent pass. A skipped pre-push pass is recorded, never claimed.
6. **Reviewer packet completeness.** Decided: the packet carries the ACs, gate
   evidence, tier, reviewer substitution, baseline failures, and the explicit
   could-not-verify list; SR-5 carries the process claims.
7. **Leftover scan noise.** Decided: added diff lines only, generated files and
   intentional script/test diagnostics excluded with a recorded reason, human
   triage; no new failing gate.
8. **Whole-file read cost.** Decided: generated, binary, and lockfiles are
   inspected via generator plus diff; that exception does not excuse unread
   generated changes (it is listed in the packet).
9. **Scope creep in the review itself.** Decided: SR-7 plus the triage log keep
   refactors out unless they fix an acceptance criterion or a real defect.
10. **The cap as a quality ceiling.** Decided: a clean first pass stops the
    process; a blocker after three passes does not merge.
11. **Generated docs.** Decided: `COMPONENT-CATALOG.md`, `drizzle/meta/*`, and
    snapshots are regenerated, never hand-edited; the diff is still read.
12. **Secrets/PII in review output.** Decided: findings use `file:line` and a
    description; the prompt forbids echoing secret values.

## 9. Rejected / deferred items

| Item                                  | Decision | Reason                                                                                                                                                                                                     |
| ------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stop hook running `npm run verify`    | Reject   | Full gate needs Postgres/MinIO/Mailpit; locally it fails for environment reasons and trains agents to ignore it. CI already runs it.                                                                       |
| Pre-push hook                         | Defer    | Duplicates CI, is bypassable, and conflicts with the one-push/one-final-check batching rule. If revisited: tracked `scripts/` entry, Gates 1–3 only (static/unit, no services), documented in `README.md`. |
| New generic leftover-scan script      | Defer    | High false-positive rate without path allowlists; manual diff-scoped sweep is cheaper and reviewable now.                                                                                                  |
| Vendoring a subagent/review framework | Reject   | Out of scope; the practice works with any fresh context.                                                                                                                                                   |
| Rewriting `AGENTS.md`                 | Reject   | The issue explicitly says this is not an `AGENTS.md` rewrite.                                                                                                                                              |
| Repo-wide `format:check` cleanup      | Reject   | #232 owns it; SR-7 only prevents unrelated reflow in this batch.                                                                                                                                           |

## 10. Verification plan (docs-only)

This change touches docs, `AGENTS.md`, the PR template, `VERIFICATION-STANDARD.md`,
and ADR-030. Per the canonical docs-only row, no service prerequisites are needed.

```bash
npx prettier --check docs/agent-workflow/SELF-REVIEW.md \
  docs/agent-workflow/WORKFLOW.md docs/agent-workflow/VERIFICATION-STANDARD.md \
  docs/adr/ADR-030-continuous-documentation-sync.md \
  AGENTS.md .github/PULL_REQUEST_TEMPLATE.md
npm run audit:settings
```

Link/read-through checks:

- `AGENTS.md` → `SELF-REVIEW.md` link resolves.
- `WORKFLOW.md` §1/§4/§7 links resolve; no duplicated SR list.
- ADR-030 addendum references #236 and the agent-workflow row.
- Every SR rule has a "how to comply" sentence and no conflicting cap wording.
- The docs-only sentence in `VERIFICATION-STANDARD.md` matches `AGENTS.md` and
  `WORKFLOW.md` §7 rule 4.
- The PR template section is always present and does not invite blockers.

**Dogfood (process validation, not a CI gate):** apply the new checklist to the
#236 diff itself. Optionally run the adversarial prompt on the #231 diff and
record whether it surfaces the known CodeRabbit findings; this is evidence the
process adds signal, not a merge gate. Time-box it to one pass.

**Gates explicitly not run:** `npm run verify`, integration, E2E. Reason:
docs-only; the touched surfaces have no runtime behavior. The report says so
rather than implying a full pass.

## 11. Acceptance-criteria mapping

| Issue AC                                                                         | Plan section                    |
| -------------------------------------------------------------------------------- | ------------------------------- |
| AC-01 `SELF-REVIEW.md` exists, linked from WORKFLOW §1 step 8 and AGENTS Always  | §4, §7.1–§7.3                   |
| AC-02 SR-1…SR-7 with "how to comply" and copy-pasteable prompt                   | §4, §5                          |
| AC-03 AGENTS requires captured output and names the guide for an unrun gate      | §4.6, §7.3, §7.6, §8.1          |
| AC-04 SELF-REVIEW in the ADR-030 agent-workflow row; Prettier-formatted          | §7.3–§7.6, §10                  |
| AC-05 If a pre-push hook is adopted, tracked under `scripts/`, README, Gates 1–3 | §9: not adopted; shape recorded |

Decision coverage: §13 maps each resolved question to the section that encodes
it; no open question remains.

## 12. Rollout / rollback

- Docs-only; no migration, feature flag, or runtime change.
- Land as one review-clean batch.
- Rollback is reverting the docs commit. No generated state or data to clean up.
- The new checklist is advisory until the team starts using it; the first
  dogfood pass is the calibration.

## 13. Resolved decisions (2026-12-11)

| #   | Question                                   | Decision                                                                                                                                                                                                                                                                                                                                            | Encoded in       |
| --- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | Full-vs-light tier too coarse?             | Keep two tiers, defined by behavior rather than path. Light covers docs/comments, generated files, and test-only changes; full covers anything that changes execution or stored data plus the listed risky areas. `src` comment-only edits and mechanical renames are light only with `typecheck`/`lint`/affected-test evidence. Escalate on doubt. | §3               |
| 2   | Known issues section mandatory?            | Always present, `None.` when empty, split into **Deferred findings** and **Gates not run** so a clean declaration cannot mask a skipped gate.                                                                                                                                                                                                       | §7.5             |
| 3   | What is a "cycle"?                         | One complete reviewer pass plus triage. The initial pass counts; re-reading a fix does not; a new reviewer invocation does. Cap = three invocations, then triage and document.                                                                                                                                                                      | §2, §4.7         |
| 4   | Docs-only clarification in scope?          | Yes, one sentence in `VERIFICATION-STANDARD.md` §4 plus the `AGENTS.md` verify bullet; it is load-bearing for SR-5, so it ships in this batch.                                                                                                                                                                                                      | §7.3, §7.6, §8.1 |
| 5   | Human review enough without fresh context? | Yes for light tier; record the substitution. For full tier the independent review is the PR review (human or bot). Never claim a pass that did not run; status reflects gates, not reviewer availability.                                                                                                                                           | §4.9             |
| 6   | Is "no findings per area" too heavy?       | Tier-dependent area lists (light: three; full: nine) and a single `Checked, no findings: <areas>` line. Coverage stays explicit without a paragraph per area; `Could not verify` remains mandatory.                                                                                                                                                 | §4.5, §5         |

Implementation note: these decisions change `docs/agent-workflow/SELF-REVIEW.md`,
`WORKFLOW.md`, `AGENTS.md`, `VERIFICATION-STANDARD.md`, the PR template, and
ADR-030 exactly as specified in §7. No decision requires a dependency, hook, or
runtime change.
