# ISS-214 — `format:check` fails on 386 files and has never run in CI

- **Issue**: ISS-214
- **Status**: Backlog (decisions pending — see §Decision required)
- **Epic**: `EPIC-013` (operational maturity & hardening)
- **Priority**: P3 — `docs`, `tooling`
- **Subsystem**: `.prettierrc.json`, `.prettierignore` (absent), `package.json`, `scripts/verify.sh`, `.github/workflows/ci.yml`
- **Source**: found 2026-12-06 while landing ISS-166 (PR #128) — `npx prettier --check` on the changed files, then on the tree
- **GitHub**: #129

## Problem

`npm run format:check` is red and always has been. Measured on `main@3fd9963`:

```
$ npx prettier --check .
[warn] … 386 files …
Code style issues found in 386 files. Run Prettier with --write to fix.
```

It is not red because somebody broke it recently, and it is not green anywhere
else either: **`format:check` is not referenced by `ci.yml`, by
`scripts/verify.sh`, or by any git hook.** `docs/agent-workflow/VERIFICATION-STANDARD.md`
lists prettier in the static tier, so the standard describes a gate that does not
exist. That is the real defect: a documented check that never runs trains everyone
to believe formatting is enforced when it is not, and then one day an agent runs it,
sees 386 files, and cannot tell pre-existing noise from damage it just caused. That
is exactly what happened in PR #128, where 15 of the 16 changed files were already
failing before the branch existed.

### Why it accumulated

Prettier is declared as `^3.4.2` and `3.10.1` is installed. Minor releases changed
markdown table formatting, so the divergence grew silently — nothing was comparing.

### Size

| | |
|---|---|
| Failing files | **386** |
| Churn if reformatted | **+6,964 / −7,018** lines |
| By type | 164 `.md`, 145 `.ts`, 58 `.tsx`, 15 `.json`, 3 `.yml`, 1 `.css` |

## Four files must not be reformatted, and one of them breaks a test

A blind `prettier --write .` was run on a throwaway worktree to measure this. It is
not safe. Each claim below was observed, not assumed.

| Path | Why it must stay byte-exact | Observed failure |
|---|---|---|
| `src/themes/generated/themes.css` | `tests/unit/design-tokens.test.ts:237-243` compares the file to `generateThemeCss()` output | reformatting it **fails one test** (`1 failed / 1,077 passed`) |
| `drizzle/meta/*.json` (12 files, −2,378 lines) | drizzle-kit rewrites them; CI's *Schema drift* job runs `git diff --exit-code -- drizzle/` | after `prettier --write`, `drizzle-kit generate` rewrites the snapshots back → **the drift job fails** |
| `docs/specs/COMPONENT-CATALOG.md` | generated from `src/components/ui/manifest.ts` | `npm run catalog:check` → `STALE` |
| `reports/*.md` (29 files) | append-only historical evidence records | `docs/operations/EVIDENCE.md` §Naming: "never edit a published bundle" — a policy violation even though nothing tests it |

`src/app/layout.tsx` also opens with a "generated"? hedge in the scan, but it is
hand-written; it is listed for completeness, not excluded.

## Scope

- Add `.prettierignore` covering the generated and historical paths above.
- Reformat the remaining tree (~343 files).
- Pin prettier so the divergence cannot silently regrow.
- Wire the gate where it actually runs.

## Out of scope

- Changing formatting policy (print width, quotes, semicolons).
- Reformatting anything in `drizzle/`, `reports/`, or `src/themes/generated/`.
- Any behavioural change to source. If a reformat changes behaviour, that is a bug.
- ISS-207's design-system gates (`catalog:check`, `theme:check`, palette gates).

## Decision required

Three ways to land this, with a recommendation.

| | Scope | Files | Verdict |
|---|---|---|---|
| **A1 (recommended)** | Code + prose; `.prettierignore` for `drizzle/`, `reports/`, `src/themes/generated/`, `docs/specs/COMPONENT-CATALOG.md`; pin prettier | ~343 | No breakage; gate becomes truthfully green |
| **A2** | A1 **plus** regenerate `themes.css` and the catalog afterwards | ~343 | Works, but the regenerated artifacts then change for formatting reasons, which muddies ISS-202's documented baseline |
| **A3** | Two PRs: (1) `.prettierignore` + pin + gate in **warn**; (2) the reformat, then flip `warn`→`error` | — | Safest to review |

A3 adds a gate while the tree is still red, which AC-07 forbids. It is a legitimate
route only if AC-07 is read as "the gate must not **block** while red": under A3 the
gate lands in `warn` (visible, non-blocking) and AC-07 is satisfied when it is
flipped to `error` in the second PR. **The chosen rollout must be recorded here
before work starts**, and AC-07 read accordingly — A1/A2 land the gate already
green, which is the reading AC-07 was written for.

Open question for the owner: prettier reformats markdown tables into padded
columns (the `ISSUES.md` registry row becomes ~400 characters wide). If that is
unwanted, exclude `.md` from the reformat — `proseWrap: "preserve"` does **not**
stop table padding.

## Acceptance criteria

- `AC-01`: `npm run format:check` exits 0 on a clean checkout.
- `AC-02`: `.prettierignore` names every generated and append-only path, with a
  comment tying each exclusion to the thing that compares it.
- `AC-03`: `drizzle/`, `reports/`, and `src/themes/generated/` are byte-identical
  to the reformat commit's **parent** (`git diff --exit-code <reformat>^ -- <path>`),
  so the check detects only changes the reformat introduced. A fixed SHA would
  start passing or failing for reasons unrelated to this work as `main` moves.
- `AC-04`: `npm run test:unit`, `npm run catalog:check`, `npm run theme:check`, and
  the CI *Schema drift* job all pass — no test relaxed, none of the four blockers
  worked around by deleting an assertion.
- `AC-05`: prettier is pinned to the version actually used, so a future `npm ci`
  cannot silently change the expected output.
- `AC-06`: the reformat commit is listed in `.git-blame-ignore-revs`.
- `AC-07`: `format:check` runs in `scripts/verify.sh` **and** as a CI step, wired
  **in the same PR that makes it green** — never added while red.

## Security considerations

None. No runtime code path changes. A reformat of `src/**` is mechanical; review it
as such, and treat any behavioural diff as a defect.

## Test requirements

- The full unit suite must pass unchanged (`1078` at `3fd9963`) — this is the check
  that catches the `themes.css` class of mistake.
- `catalog:check` and `theme:check` must pass.
- CI *Schema drift* must pass, which is the check that catches the `drizzle/` class
  of mistake.

## Verification

```bash
npm run format:check          # AC-01
git diff --exit-code HEAD^ -- drizzle/ reports/ src/themes/generated/   # HEAD = the reformat commit
npm run test:unit             # AC-04
npm run catalog:check
npm run theme:check
npm run db:generate -- --name drift-check && git diff --exit-code -- drizzle/
```

## Required evidence

- Before/after `format:check` output (386 → 0).
- The three `git diff --exit-code` results proving generated paths were untouched.
- Unit-suite output with the same test count as the baseline.
- The CI run that proves the drift job still passes with the reformat in place.

## Sequencing

**This should land before ISS-202, not after** — and the dependency is recorded on
both sides (here and in `ISS-202`'s §Dependencies as an ordering note).

Reason: a ~343-file reformat conflicts with every open branch, and ISS-202 rewrites
five files that are in the reformat set. If an agent is mid-work, their branch
should be cut after this merges. Publish the plan and the ignore list first so
downstream agents rebase once, knowingly.

This is a *soft* ordering, not a hard block: ISS-202 can start, but its diff will
need a rebase through the reformat if it lands second.

## Documentation updates (ADR-030)

- `docs/agent-workflow/VERIFICATION-STANDARD.md` — state that prettier is now a
  real gate, and where it runs.
- `CONTRIBUTING.md` — the `format` / `format:check` commands and the ignore list.
- `docs/planning/ISSUES.md` — register this issue.

## Completion checklist

- [ ] Decision recorded (A1 / A2 / A3, and whether `.md` tables are reformatted)
- [ ] `.prettierignore` covers all four blockers with a stated reason each
- [ ] Reformat applied; generated paths byte-identical
- [ ] `format:check` green and wired into `verify.sh` + CI
- [ ] prettier pinned; `.git-blame-ignore-revs` updated
- [ ] All gates pass with no test weakened
