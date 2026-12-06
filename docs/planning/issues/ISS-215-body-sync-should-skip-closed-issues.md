# ISS-215 — Body sync reports permanent drift on issues it should not touch

- **Issue**: ISS-215
- **Status**: Ready
- **Epic**: `EPIC-013` (operational maturity & hardening)
- **Priority**: P3 — `tooling`, `tracker`
- **Subsystem**: `scripts/sync-issue-plans.ts`
- **Source**: found 2026-12-06 while landing ISS-166 (PR #128); the same class as the `FAILED #n` defect fixed there
- **GitHub**: #130

## Problem

`scripts/sync-issue-plans.ts` refuses to overwrite a remote issue body that was not
written by itself. That guard is correct and must stay. But two of the three issues
it currently blocks on are **closed**, so the tool proposes a write that nobody can
or should perform — and will do so on every dry-run, forever.

```
$ npx tsx scripts/sync-issue-plans.ts --all
[sync] #118 … would be DRIFT-BLOCKED on --apply: remote body was not written by this tool.
[sync] #119 … would be DRIFT-BLOCKED on --apply: remote body was not written by this tool.
[sync] #125 … would be DRIFT-BLOCKED on --apply: remote body was not written by this tool.
[sync] Dry-run complete: 36 spec(s) reviewed, 3 drift-blocked, 25 skipped.
```

This is the same failure shape PR #128 fixed for `sync-issue-state.ts`: a permanent,
technically-correct warning that has no action attached to it. An operator who sees
`DRIFT-BLOCKED` every run learns to skim past the word, which is precisely how a
real drift incident gets missed later.

### Why `--force` is the wrong resolution

Forcing would actually be a regression in two different ways:

| Issue | Remote body (what forcing deletes) | Spec body (what forcing installs) | State |
|---|---|---|---|
| **#118** (ISS-211) | the **original finding**: the release gate requires `SMTP_HOST`/`SMTP_PORT` while no runtime transport reads them | the **fix narrative** | **closed** |
| **#119** (ISS-212) | the **original finding**: `BETTER_AUTH_SECRET` is read in one place and does not sign sessions | the **fix narrative** | **closed** |
| **#125** (ISS-213) | a deliberate hand-written "Verified against `main`" analysis | the generic spec | open, correctly |

For #118/#119 the remote body is the evidence of what was broken; the spec body is
the record of how it was fixed. Replacing one with the other on a **closed** issue
destroys the finding to attach a resolution that the closing comment already covers.
This is the opposite of the repository's evidence rule.

## Scope

- **Skip closed issues entirely.** A closed issue's body is history; stop proposing
  to write it. This is the fix, and it makes two of the three lines disappear by
  being *correct* rather than by overriding a guard.
- Keep the drift guard exactly as it is for open issues.
- Where a resolution genuinely needs to be visible on a hand-written issue, post it
  as a **comment** (append-only), never as a body replacement. This is a documented
  workflow, not new code.

## Out of scope

- Removing or weakening the drift guard.
- Rewriting any existing remote body, including via `--force`.
- Editing the hand-written #125 body. It is better than the spec.
- `sync-issue-state.ts` — the matching defect there is already fixed in PR #128.

## Acceptance criteria

- `AC-01`: A spec linked to a **closed** issue is reported as settled/skipped, not as
  drift-blocked. No `--apply` run can propose writing a closed issue's body.
- `AC-02`: The drift guard still blocks an **open** issue whose body lacks the sync
  marker — proved by test, not by inspection.
- `AC-03`: `--force` remains the only way to overwrite a hand-written open body, and
  its behaviour is unchanged.
- `AC-04`: A dry-run over the tree produces **no** `DRIFT-BLOCKED` line for #118 or
  #119, and exactly one for #125 — which is correct, because #125 is open and
  hand-written.
- `AC-05`: Reasons are distinct text, so the summary can tell "settled (closed)"
  apart from "blocked (hand-written)" apart from "skipped (no issue linked)".
- `AC-06`: Unit tests cover all three, plus the case where `gh` is unavailable and
  remote state is unknown — an unknown state must not be read as "closed".

## Security considerations

None. No credentials, no auth path. Continue to use `gh` for transport so no token
is handled by this script.

## Test requirements

- Unit: closed issue → settled; open + unmarked → drift-blocked; open + marked →
  syncs; `gh` unavailable → plan unchanged (not treated as closed).
- Unit: summary line counts settled and blocked separately.
- Manual: `npx tsx scripts/sync-issue-plans.ts --all` shows one drift line, not three.

## Verification

```bash
npx tsx scripts/sync-issue-plans.ts --all      # AC-04
npx vitest run tests/unit/sync-issue-plans.test.ts
```

## Required evidence

- Dry-run output before/after (3 drift-blocked → 1).
- Unit output covering the four cases.
- Confirmation that no `--apply` or `--force` was run against any issue body.

## Note: the shipped guidance is ahead of the tool

`docs/agent-workflow/ISSUE-STANDARD.md` documents "closed issues are skipped"
as current behaviour. That is the **target** state this issue delivers, not what
the script does today — body sync still reads the body without checking issue
state, so a *marked* body on a closed issue is still eligible for a `--apply`
overwrite without `--force`. Treat the guidance as the contract this issue makes
true, and do not rely on the skip until `AC-01` lands.

## Follow-up, not this issue

For #118/#119 the resolution is worth making visible without touching the body.
They are closed, so the comment is a historical footnote, not a live update:

```bash
# 1. write the resolution text to a file
cat > /tmp/118-resolution.md <<'EOF'
Resolved by ISS-211 (PR #121, merged). `resolveEmailTransport` is now the single
decision point shared by the release gate and the runtime; `EMAIL_PROVIDER` is
required in production and Mailpit cannot be selected there; `SMTP_HOST`/`SMTP_PORT`
are no longer required by the deploy manifest. The finding above is preserved as
written — this comment is the outcome, not a replacement.
EOF

# 2. post it
gh issue comment 118 --body-file /tmp/118-resolution.md
```

Repeat for `119` with ISS-212's outcome, stated precisely: sessions are
`v1.<sid>.<mac>`, the MAC is verified before any query, and rotation invalidates
every **signed** token — but `SESSION_TOKEN_LEGACY_ACCEPT` defaults to **accepting**
(`modules/auth/session-token.ts:121`; `verifySessionToken` returns
`{ok: true, format: "legacy"}` for a bare `sid` with no MAC at all, `:141-144`), so
a stolen legacy bare-hex token still authenticates after a rotation. Rotation only
revokes everything once legacy acceptance is off (`SESSION_TOKEN_LEGACY_ACCEPT=false`)
and the legacy rows are gone. Do not restate the stronger claim. Append-only,
preserves the finding, answers "how was this fixed?". An operator action.

## Documentation updates (ADR-030)

- `docs/agent-workflow/ISSUE-STANDARD.md` — the drift guard's behaviour on closed
  issues, and the comment-not-replace rule for hand-written bodies.
- `docs/planning/ISSUES.md` — register this issue.

## Completion checklist

- [ ] Closed issues excluded from body sync, with the reason in the output
- [ ] Drift guard unchanged for open issues, proven by test
- [ ] `gh`-unavailable path proven not to assume "closed"
- [ ] Dry-run shows one drift line, for the one issue that is genuinely hand-written
- [ ] No issue body overwritten
