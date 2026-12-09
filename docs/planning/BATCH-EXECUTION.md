# Batch execution — pre-audit issues vs. audit fixes

**Purpose:** decide what runs before the audit fixes, and package it so each
batch is one reviewable PR with one command. Written 2026-12-05 against
`befd513` (main after PR #72 + #73).

> **Historical plan (2026-12-09).** This is the 2026-12-05 batch plan, not a
> current task list. Several rows are now done or obsolete; GitHub issues are the
> record (ADR-037). Dated "done/obsolete" markers below are kept as history.

**Short answer to "can we batch the pre-audit issues?":** _partly, and only
where an issue is still open._ Of the five pre-audit issues that are still
open, **four are already implemented or waiting on a human check** — scripting
them would either duplicate finished work or re-break verified code. The one
genuinely scriptable cluster is **ISS-127 (email/newsletter/contact)**, and its
component #1 is the P2 "correlated submission" the storefront audit filed as
**F-S01** — so it should be sequenced _with_ the audits, not before them.

---

## 0. Run order (recommended)

| Order | Batch                                                      | Why here                                                                                                                                                                                                                                                                   |
| ----- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0     | `00-mechanical` (audit fixes 01–08)                        | Unblocks everything: indexes speed up later work, error boundaries make later bugs debuggable, CI gates protect later PRs. Verified green on `befd513`.                                                                                                                    |
| 1     | `10-truth-and-preflight`                                   | The audits handed issuers three contradictions (drift gate, `LEGAL_ROUTES_ENABLED`, `RELEASE_GATE_ENABLED`) plus a pre-existing audit finding. Fixing the _inputs_ before filing 25 specs stops the specs being wrong on arrival. Small, mechanical, no user-visible risk. |
| 2     | `20-iss127-inbox`                                          | Closes F-S01/F-S02 (contact always-success, `From` spoofing) and unblocks ISS-127 Phases B–D. Includes a DB migration → the first batch that needs review by a second pair of eyes.                                                                                        |
| 3     | Audit Sprint 0 (`ISS-165+`)                                | Correctness/security: inactive variants, free shipping, checkout identity, order-page auth, inventory adjust, product-create bypass.                                                                                                                                       |
| 3.5   | Design-system Sprint 0 (`ISS-200`–`ISS-202`)               | Token contract + atoms + invalid-utility repair. **Must precede** the admin/surface migration and any new UI; doing components before tokens multiplies rework. No behaviour change, so it can run beside the audit Sprint 0 where files do not overlap.                   |
| 4     | Audit Sprint 1/2                                           | Pagination, admin surfaces, SEO, features.                                                                                                                                                                                                                                 |
| 4.5   | Design-system Sprints 1–3 (`ISS-203`–`ISS-207`, `ISS-210`) | Admin/account/auth surfaces, storefront templates, token expansion, governance, catalog/guide. Runs with the surface work it touches; `ISS-208` (config split) pairs with F-C03.                                                                                           |
| 5     | Verification batch (+ demo → live)                         | ISS-128 drills, ISS-118 enablement, `env:push` verification, and the legal-mode guard (ISS-131).                                                                                                                                                                           |

**Note on ISS-118/ISS-128 — verified 2026-12-05 against GitHub, not just docs.**
`RELEASE_GATE_ENABLED` is **set and working**: the `v0.1.1` release run
(2026-12-05T02:42Z, `completed/success`) executed all 28 steps including
_Backup before migration_, _Apply expand migrations_, _Deploy exact SHA to
Vercel_, _Post-deploy smoke_ and _Write/Upload release evidence_. So the
release path is live, and the old "pending production-environment enablement"
line in ISS-118 is stale.

What actually remains, and what each needs:

| Remaining item                                            | Needs                                                                | Automatable?                                                                     |
| --------------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Rollback drill                                            | `gh workflow run rollback.yml` against a preview target + `smoke.ts` | **Partly** — script the drill + evidence capture; the operator still triggers it |
| N-1 compatibility                                         | previous tag's suite against the current schema                      | **Partly** — same shape as the existing migration-rehearsal job                  |
| Confirm applied migrations + backup evidence for `v0.1.1` | read the run's artifacts                                             | **Yes** — `gh run view` + artifact download                                      |
| Environment secrets audit                                 | `gh api .../environments/production/secrets`                         | **No** — the sandbox token has read-only issue scope (403)                       |
| Legal `live` decision                                     | the wizard (ISS-131)                                                 | No                                                                               |

So: **yes, we have everything needed** — except one thing the sandbox cannot
see (which secrets exist in the `production` environment). Run
`npm run env:check -- --file .env.production` (PR #73) or
`gh secret list --env production` locally to close that gap; everything else is
a drill + evidence task.

**Note on ISS-130 — yes, hand it to another agent.** It has no runtime surface,
no migration, no shared state: it is a version anchor, an upgrade guide and an
optional upgrade preflight (§A–§D of the spec). Two rules so parallel work does
not collide: (1) it must not touch `package.json` scripts that the fix session
also edits — coordinate on `issues:*` and `env:*` names before merging; (2) it
should branch from `main`, not from the audit branch, because its files
(`README.md`, `docs/operations/`, `scripts/doctor.sh`) overlap the fix session's
write set. Its acceptance criteria are already written; no spec work needed.

---

## 1. `00-mechanical` — audit fixes 01–08

```bash
bash scripts/fixes/00-run-all.sh --dry-run   # 35 planned lines (dry-run)
bash scripts/fixes/00-run-all.sh --apply
npm i -D @vitest/coverage-v8
npx drizzle-kit generate                     # 0009 (0008 is PR #72's consent migration)
sed -i '1i -- migration-phase: expand' drizzle/0009_*.sql
npm run build && npm run verify
```

Verified on `befd513`: 35 planned / 38 written entries, `tsc` clean, lint 0 warnings, 52 unit
files / 413 tests pass, `drizzle-kit generate` emits exactly the 17 indexes,
`check-evidence-hygiene.ts` passes.

---

## 2. `10-truth-and-preflight` — fix the contradictions the audits found

These are **pre-audit documentation/contract bugs** discovered _by_ the audits.
They must land before the 25 audit specs are written, otherwise the specs cite
stale behaviour.

| #   | Item                                          | Evidence                                                                                                                                                                                                                                                                                                                                                                             | Why it is first                                                                                                    |
| --- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| 1   | **Drift gate message misdiagnoses the cause** | `checkDrift()` runs `npm run db:generate` then fails on any changed `drizzle/` file — correct behaviour, but it reports "schema drift detected; regenerate and commit" for **every** failure, including the normal case where the pending migration simply has not been generated yet. Verified: it is _not_ reading `.next` (an earlier audit note said so and has been corrected). | It guards every later migration, including fix 04's 0009; a misleading message cost real time during verification. |
| 2   | **`LEGAL_ROUTES_ENABLED` still referenced**   | `contract-migration.yml:123`, `env-manifest.ts:37` (`GITHUB_VARIABLE_NAMES`), while release/smoke no longer read it. Already logged in ISS-131.                                                                                                                                                                                                                                      | `env:push` will keep pushing a dead variable.                                                                      |
| 3   | **`RELEASE_GATE_ENABLED` unverified**         | ISS-118/128 blocked on it; GitHub API returns 403 from this sandbox.                                                                                                                                                                                                                                                                                                                 | Cheap to verify, unblocks two issues.                                                                              |
| 4   | **Two overlapping release-report files**      | `verify.sh` writes `reports/FINAL_RELEASE_REPORT.md`; `reports/FINAL-RELEASE-GATES.md` also exists and is tracked. Both real, but it is unclear which is authoritative.                                                                                                                                                                                                              | Evidence trail integrity — a reader cannot tell which file a release cites.                                        |
| 5   | **Duplicate EPIC-011 documents**              | `epics/EPIC-011-merchant-growth-features.md` (issue #16) and `epics/EPIC-011-storefront-polish-and-release.md` (the one with the child table).                                                                                                                                                                                                                                       | Tracker ambiguity.                                                                                                 |
| 6   | **Open issues whose specs say Done**          | #52 (ISS-125 → Verification), #53 (ISS-126 → merged), #54 (ISS-127 → Ready), #57 (ISS-128 → Verification).                                                                                                                                                                                                                                                                           | See §5 — this is a sync problem, not a code problem.                                                               |

Proposed script: `scripts/fixes/10-truth.sh` (dry-run default) that (1) makes
`checkDrift()` fail loudly with "run `npm run build` first" instead of
returning a stale verdict, (2) drops `LEGAL_ROUTES_ENABLED` from the manifest
and contract workflow, (3) fixes the `verify.sh` path, (4) archives the
duplicate epic with a pointer. Items 3 and 6 are `gh` commands, listed
separately because they mutate GitHub, not the repo.

---

## 3. `20-iss127-inbox` — the one scriptable pre-audit cluster

ISS-127 has four phases. **Only Phase C (contact inbox) plus the `From` fix
overlaps the audits**, and it is the highest-value open work: today the
contact form reports success for mail that never left the box (F-S01) and
spoofs the `From` header (F-S02).

| Phase                        | Status                                           | Scriptable?                                              |
| ---------------------------- | ------------------------------------------------ | -------------------------------------------------------- |
| A — Resend adapter           | Provider swap, needs an API key + DNS work       | **No** — credentials + deliverability testing            |
| B — Newsletter lifecycle     | Unsubscribe tokens, double opt-in, list export   | Partly — pure token/crypto + migration, testable offline |
| C — Contact inbox            | Persist-first, real errors, honeypot, rate limit | **Yes** — pure DB + server action, fully testable        |
| D — Consent audit completion | Depends on ISS-131 decisions                     | No — blocked on policy                                   |

Proposed script: `scripts/fixes/20-iss127-inbox.sh` that scaffolds (not
auto-merges) the Phase C slice:

1. migration `0010` — `contact_messages` table (`id`, `email`, `name`,
   `subject`, `message`, `status`, `ip_hash`, `user_agent_hash`, `created_at`,
   `handled_at`, `handled_by`) + indexes on `status/created_at`.
2. `src/modules/contact/service.ts` — `submit()` persists **first**, then
   queues mail; returns a real result; never swallows transport errors.
3. `actions/contact.ts` — honeypot + fixed-window rate limit (reuse the
   owner-claim limiter pattern), `Reply-To: customer`, `From: store address`.
4. `/admin/contact` — list + status transitions, capability-gated.
5. Tests — integration (persist-first, transport failure surface) + unit
   (rate limit, honeypot) + e2e (real error rendered).

Because it adds a migration and a new admin surface, this batch is the first
that should go through a **spec + PR review**, not a blind script run.

---

## 4. What must _not_ be scripted

| Issue                                     | Why not                                                                                                                                                           |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ISS-118 / ISS-128                         | Remaining work is a production drill with real credentials; scripting it risks flipping a release variable. Automate only the _check_, never the _flip_.          |
| ISS-129 (Done, #59)                       | Already merged in PR #73. Re-scripting would duplicate `push-env.ts`.                                                                                             |
| ISS-131 (legal guard)                     | Five policy decisions pending (demo sales allowed? trusted production context? bootstrap path?). Writing code first would lock a decision the owner has not made. |
| ISS-130                                   | Docs/distribution; no runtime surface.                                                                                                                            |
| Any spec already at "Done"/"Verification" | Scripting it re-implements verified behaviour and destroys the evidence trail.                                                                                    |

---

### 4.1 Sandbox write scope (verified 2026-12-05)

The agent's GitHub token reads issues/PRs/runs but **cannot write**: `gh issue
create`, `gh issue close` and `gh variable list` all return
`Resource not accessible by integration` (403), while `git push` works. So
issue creation, state changes and variable reads must be run by the operator or
in a session with a write-scoped token. That constraint is why the tracker scripts
existed — and why they are gone (ADR-037): the write scope problem is real, but a
reconciler is not the answer to it. File and close issues directly, from a token
that is allowed to.

## 5. Tracker truth (found while reviewing)

`sync-issue-plans.ts` is **body-only by design** ("Never touches issue state
(open/close/labels/comments)"). Consequence on `befd513`:

| GitHub      | Spec status                      | Reality        |
| ----------- | -------------------------------- | -------------- |
| #53 ISS-126 | Verification — merged in PR #72  | Open           |
| #52 ISS-125 | Verification                     | Open           |
| #57 ISS-128 | Verification — `v0.1.1` released | Open           |
| #54 ISS-127 | Ready, not started               | Open (correct) |

The bodies also contain the plaintext merge instruction quoted by ISS-126.
The recommendation recorded here at the time was a script to reconcile the two.
It was built, it worked, and it was retired on 2026-12-06 (ADR-037) — because the
two copies were the problem, not the reconciliation. **The "open issue that shipped"
problem is now solved by there being one copy: close the issue when the work ships.**

---

## 5.1 Follow-up queue after PR #74 (`de5cf11`)

PR #74 merged 2026-12-05T08:28Z with all seven checks green (verification,
schema drift, migration phase, migration rehearsal, GitGuardian, Vercel,
preview comments). The merged tree re-verified: `tsc` clean, 53 unit files /
416 tests pass.

Ordered by "unblocks the most, costs the least":

| #   | Task                                                                                                                                                | Who              | Why first                                                                                                                                                                                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | ~~`npm run issues:state:apply`~~ **obsolete** — script deleted (ADR-037); #15/#18/#29/#50 were closed by hand                                       | —                | The merged PR already unblocked it; the sandbox token is read-only for issues                                                                                                            |
| 2   | Close #52, #53, #57 by hand with evidence links                                                                                                     | operator         | All three are `Verification`; deliberately never auto-closed. #53/#52 shipped in PR #72, #57 shipped `v0.1.1`                                                                            |
| 3   | ~~`gh issue create` for the 12 new specs (`ISS-156`…`167`) + paste numbers into each `GitHub:` line, then `npm run issues:sync:apply`~~ **obsolete** — ADR-037 retired the body-sync script; GitHub issues are the record | — | Their bodies are already live issues; nothing further to sync |
| 4   | ~~Run `00-run-all.sh --apply` as its own PR~~ **done** — PR #89 `97cc761`                                                                           | agent            | Shipped 2026-12-05T21:15Z, 9/9 checks green                                                                                                                                              |
| 5   | ISS-160 (dependency majors) — **3 of 4 steps done**, see §5.1.2. Steps 1–2 + the wizard sit together in PR #97, blocked on billing                  | agent            | 3 high advisories, one of them a SQLi in the ORM; conflicts with any concurrent drizzle/zod work                                                                                         |
| 6   | ~~ISS-131 wizard (owner → disclaimer → legal editors → GO LIVE)~~ **done** — in PR #97                                                              | agent            | Implemented 2026-12-05; merges with item 5 once billing is restored                                                                                                                      |
| 7   | Audit Sprint 0 (`ISS-170`…) — **all four fixes done: C-01 + C-02 + C-02a in PR #102, ISS-180 + ISS-181 in PR #105 (green)**. Remaining: F-C02/F-C03 | agent            | PR #105 all six jobs green on `8644434`, including Gate 6 and themed Gate 6b. Gate 6 had failed for four runs on a missing `ORDER_PROOF_SECRET` provision, not on the authorization code |
| 8   | ISS-167 contact inbox                                                                                                                               | agent            | Pre-audit issue + closes F-S01/F-S02                                                                                                                                                     |
| 9   | Drills: rollback + N-1 (ISS-159), then close ISS-128/#57                                                                                            | operator + agent | Needs a preview target; script the drill, operator triggers                                                                                                                              |
| 10  | ISS-158 observability, ISS-157 LLM cost                                                                                                             | agent            | Before enabling the AI module or taking real traffic                                                                                                                                     |
| 11  | ISS-163 ARCO rights, ISS-164 incident readiness                                                                                                     | agent            | Compliance/launch, after the above                                                                                                                                                       |
| 12  | ISS-130 distribution                                                                                                                                | other agent      | No runtime surface; branch from `main`, avoid `package.json` scripts                                                                                                                     |

### 5.1.1 What PR #89 actually cost (2026-12-05)

The mechanical fixes were mechanical. The gates around them were not, and the
first CI run failed three of them. Worth reading before scheduling item 5,
because ISS-160 touches the same CI gates:

- **Fix 07 was wrong.** Hoisting `resolveCheckoutConsent` above the cart read
  looked like a pure reordering. It is not: the function _throws_ when the
  bundle is not release-ready, so a settled order could no longer replay after
  a policy edit. Integration test caught it. Correct shape is to hoist the
  **read** (`readLegalBundle` never throws) and keep the **resolution** lazy.
  _Rule:_ a "just move it earlier" fix on a function whose contract is to
  throw is a behaviour change. Check what it throws on before hoisting.
- **`gitleaks/gitleaks-action` is not usable here.** It needs a
  `GITLEAKS_LICENSE` for organization-owned repos and resolves owner type over
  the API; it failed in 15s on a clean tree. The CLI, pinned by version and
  sha256, replaced it.
- **History is scanned, so history matters.** Two of the four real findings
  were in commits, not in `HEAD`. A fixture deleted from the tree is still in
  the repository.
- **`npm audit --audit-level=high` is a false gate while advisories are open.**
  It fails on ISS-160's four advisories on every PR, which teaches everyone to
  ignore the job. `scripts/check-dependency-audit.ts` +
  `.github/audit-allowlist.json` block new advisories and expire old
  allowances by date.

**Consequence for item 5:** fixing ISS-160 will need to _remove_ entries from
`.github/audit-allowlist.json` as each advisory clears, and the migrations/
checkout gates above are the ones most likely to react. Sequence the dependency
bumps one package at a time.

### 5.1.2 ISS-160 progress and the CI billing block (2026-12-05)

Four migrations, one advisory group each. Steps 1–2 are merged; step 3 is
verified locally but blocked on GitHub Actions billing; step 4 is subsumed by
step 3.

| Step | Package                                | PR                            | State                 |
| ---- | -------------------------------------- | ----------------------------- | --------------------- |
| 1    | zod 3 → 4.6.7                          | #96 `6092f5b`                 | **merged**, 9/9 green |
| 2    | drizzle-orm 0.39 → 0.45.4 (+ kit 0.31) | #97 `ceab6a9`                 | open, CI blocked      |
| 3    | next 15 → 16 + next-intl 3 → 4         | `arena/next16-hold` `dc6517a` | open, CI blocked      |
| 4    | postcss                                | —                             | resolved by step 3    |

**The billing block.** From 2026-12-05T22:58Z every workflow run fails in ~3s
with _"The job was not started because recent account payments have failed or
your spending limit needs to be increased."_ This is account-wide: `main` at
`6092f5b` and Dependabot PRs fail identically. It is **not** a code failure —
do not chase it. Only the operator can clear it, in GitHub → Settings →
Billing & plans. Until then, verify locally and say so in the PR.

**Step 3 is pushed to `arena/next16-hold`, not the session branch.** It is a
large, mostly-mechanical diff (lint migration + 6 real React fixes) and pushing
it into the session branch would leave CI-red commits as the branch tip. Apply
it after billing is restored:

```bash
git fetch origin arena/next16-hold
git cherry-pick dc6517a          # or: git am reports/handoff/iss-160-step3-next16.patch
```

A patch copy is committed at `reports/handoff/iss-160-step3-next16.patch` so
the work survives even if the branch is pruned.

**What step 3 costs, so it is not a surprise next time** — Next 16 is not a
version bump:

- `revalidateTag(tag)` now _requires_ a cacheLife profile and only expires.
  The single call site is a Server Action doing read-your-own-writes, so the
  correct replacement is `updateTag(tag)`, not `revalidateTag(tag, "max")`
  (which compiles and silently shows stale content after a save).
- `next lint` is removed. `eslint-config-next` 16 needs ESLint ≥9 + flat
  config: `.eslintrc.json` → `eslint.config.mjs`, `next lint` → `eslint .`.
- The stricter ruleset surfaced **10 pre-existing problems**, 6 of them real
  (three providers reading storage in effects, a props-mirroring modal, an
  impure `Date.now()` in render). Budget a day for this, not an hour.
- Next 16 ships no `exports` map, so `next/server` stops resolving under
  Node's ESM resolver. Vitest needs `ssr.noExternal: ["next-intl"]` plus a
  `next/server` → `next/server.js` alias; the Next build is unaffected.

**Do not batch**: ISS-118/ISS-128 drills (production), ISS-131's policy step
(now a wizard, so no policy decision remains — but the disclaimer wording is
the owner's), anything already `Done`.

## 6. Batch summary

| Batch                    | Items                                                | Risk                             | Gate                             |
| ------------------------ | ---------------------------------------------------- | -------------------------------- | -------------------------------- |
| `00-mechanical`          | audits 01–08 (35 planned writes)                     | Low                              | `npm run verify` green           |
| `10-truth-and-preflight` | 6 repo/doc fixes + 2 `gh` checks                     | Low                              | preflight dry-run; `gh` reads    |
| `20-iss127-inbox`        | migration 0010 + contact service/admin/tests         | Medium (migration + new surface) | integration + e2e                |
| Verification             | ISS-118/128 drills, `env:check`, legal-mode decision | High (touches production config) | owner sign-off + evidence bundle |

Total new script-shaped work before the audit Sprint 0: **two scripts**
(`10-truth.sh`, `20-iss127-inbox.sh`) — both dry-run first, both gated. The
other four open pre-audit issues are drills, decisions, or docs and should stay
manual.

## §5.2 Sprint 0 findings that changed on re-verification (2026-12-05)

Every Dashboard/Account/Storefront critical was re-run against `main@85af9c9`
before writing specs, because the audits were written against an older tree.

| Finding                         | Status on `main@85af9c9`                                                                                                                                         |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| C-01 dashboard adjust           | **still broken** — field `delta` vs read `adjustment`                                                                                                            |
| C-02 product-create bypass      | **still broken** — 3 non-transactional inserts                                                                                                                   |
| **C-02a** (new)                 | **unsellable stock**: the action omits `availableStock`, so every dashboard-created product has 0 sellable units. Not in the audit; recorded as C-02a under C-02 |
| F-C02 inactive variants         | still broken — PDP has no `isActive` filter                                                                                                                      |
| F-C03 free shipping             | still broken — $500 flat vs "$100 free" copy                                                                                                                     |
| U-C01 / G-C06 checkout identity | still broken — `actions/commerce.ts` has zero `userId`                                                                                                           |
| U-C02 order-page auth           | still broken — page has zero `getCurrentUser` calls                                                                                                              |

Two corrections to the audit text that do **not** replace the canonicals:

1. C-02's "(c) partial failure leaves an orphan product" understates it. The
   damage is on the _successful_ path (C-02a), which is why the bug survived:
   the product is created, looks stocked, and cannot be sold.
2. The existing fixture in `tests/integration/admin-product.test.ts`
   reproduced the bug (partial insert, `totalStock`-only assertion) and passed.
   Fixed in the same PR as the code, because a fixture that mirrors the bug is
   worse than no fixture.

### Ordering constraints discovered

- **ISS-180 → ISS-181.** Until the web checkout action persists `user_id`,
  every web order has `user_id = NULL`. An ownership check landed first would
  classify the buyer as a guest and lock them out of their own order — a
  user-visible outage, not a hardening.
- **ISS-158 → ISS-161**, and both specs say "new `middleware.ts`" when
  `src/middleware.ts` already exists and carries the maintenance 503s, the CORS
  allowlist and the headless-storefront 404s. Whoever writes 158 or 161 must
  _extend_ it, not replace it.
- **ISS-160 next16 → #94 vitest, #93 eslint-config-next.** #93 is superseded by
  `dc6517a`, and #94 touches `vitest.config.ts`, which `dc6517a` rewrites.

---

## 7. `30-design-system` — audit-derived UI contract

**Source:** `docs/planning/DESIGN-SYSTEM-AUDIT.md` (`DS-*`), standard in
`docs/specs/DESIGN-SYSTEM_SPEC.md`, decision in ADR-037.

**Why it is its own batch:** the design system spans `src/components`, `src/app`, `src/themes`,
`tailwind.config.ts`, and `globals.css`. It cannot be folded into a per-surface audit fix without
re-migrating the same files twice, and it must land **tokens first**.

| Step | Issues                                       | Gate                                                                                                         |
| ---- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| 0    | `ISS-200` token contract + generated CSS     | preset switch visibly changes the shell; no invalid utility; token/contrast tests                            |
| 0    | `ISS-201` atoms                              | atoms exist, tested, manifest complete                                                                       |
| 0    | `ISS-202` auth/setup/admin-form migration    | zero palette classes in those files; labels/focus/errors correct                                             |
| 1    | `ISS-203` admin surfaces                     | one shell across 28 files; density switch                                                                    |
| 2    | `ISS-204` storefront templates/screens/slots | all 10 defaults extracted; every slot used/reserved                                                          |
| 2    | `ISS-205` token expansion II                 | type/space/elevation/motion/layout/component/density exist                                                   |
| 3    | `ISS-206` prompts/docs                       | docs match code; six prompts                                                                                 |
| 3    | `ISS-207` governance gates                   | palette/manifest/slot/contrast gates in `verify`                                                             |
| 0→3  | `ISS-210` catalog + contributor guide        | manifest/catalog exist from Sprint 0; AGENTS/WORKFLOW/templates point at them; duplicate preflight in review |
| —    | `ISS-208` config split                       | brand/policy/features/navigation separated; free-shipping single source (with F-C03)                         |

**Parallel-safety:** `ISS-200` is serialized (it changes the Tailwind config and generated CSS that
every other UI PR consumes). `ISS-201`/`ISS-202` touch disjoint files from the audit Sprint-0
correctness fixes except admin product forms (coordinate with `ISS-170`). `ISS-208` touches
`store.config.ts`, which the free-shipping fix (F-C03) also touches — same PR or ordered.

**Rollout:** gates start `warn`; flip to `error` only after the migration step is verified
(`ADR-037` §Governance). Never silence a gate to land a surface.
