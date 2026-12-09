# Open-issue triage at `4f1e543` (2026-12-06)

> **Post-merge note.** `origin/main` moved to `a9c62eb` (PR #104, ISS-157 +
> ISS-182) while this work was in review; the branch was merged and re-verified
> on top of it (see the appended sections of both evidence bundles). Two rows
> below are therefore already outdated in the good direction: **#78 ISS-157 is
> merged**, and the new `settings:manage` capability from ISS-182 coexists with
> `contact:manage`.

Scope: the 15 non-`ISS-2XX` open issues, checked against the tree rather than
their own status lines. `ISS-200`…`ISS-210` (#106–#115) are excluded — a
parallel agent owns that block.

**GitHub writes are blocked for this session's token** — `gh issue
comment/close`, GraphQL `addComment`, and `sync-issue-plans.ts --apply` all
return `403 Resource not accessible by integration`, the failure already recorded
in `docs/operations/SETUP.md`. The prepared comment/close runbook is
[`PENDING-GITHUB-SYNC.md`](./PENDING-GITHUB-SYNC.md). That runbook and this triage
are historical: ADR-037 retired the script-driven tracker and made GitHub issues
the record.

Method: `npx tsx scripts/sync-issue-state.ts` for tracker state, plus a direct
read of the code each issue claims to describe. Baseline before any change:
`typecheck` ✓, `lint` ✓, 493 unit tests ✓, hygiene gate ✓, and the sandbox
toolchain from `docs/guides/SANDBOX-TOOLCHAINS.md` (PostgreSQL 19 + Chromium
158) for the integration and E2E gates.

## What was actionable and is now done

| Issue | Was | Now |
|---|---|---|
| **#88 ISS-167** contact inbox | `submitContactMessage` emailed only, always returned `success: true`, and put the visitor's address in `From` | Persist-first inbox on migration `0010`, `From` = store / `Reply-To` = visitor, honeypot + rate limit, `/admin/contact` with audited transitions. `reports/ISS-167-LOCAL-EVIDENCE.md` |
| **#86 ISS-165** evidence hygiene | Gate 7 existed, but 0 of 37 bundles had a provenance header and the checker only *claimed* to look for one | `scripts/capture-evidence.ts`, header + empty-review checks, explicit `reports/LEGACY-EVIDENCE.md` allowlist, review rule decided. `reports/ISS-165-LOCAL-EVIDENCE.md` |
| **#87 ISS-166** tracker reconciliation | No test proved the parser handles the real status formats | `tests/unit/sync-issue-state.test.ts` (7 tests). Dry-run confirms **no `Done` spec is still open**; the only open criterion is the owner's sign-off for `--apply` |

## Stale status lines corrected (no code was missing)

| Issue | Claim | Reality at `4f1e543` |
|---|---|---|
| **#54 ISS-127** | "implementation not started" | Phase C **shipped** as ISS-167. Phase A is **partial**: `replyTo` exists, the provider switch and the fail-closed rule do not. Phase B (newsletter status/consent columns) is genuinely absent — `newsletter_subscribers` has only `id/email/source/timestamps`. Phase D is blocked on policy. Spec now carries a per-phase table and stays **open**. |
| **#60 ISS-130** | "Verification" | Correct, and merged in PR #76. Needs a human evidence check (a real downstream upgrade run), not code. Comment added; issue stays open. |
| **#80 ISS-159** | "Verification — drills pending" | Correct and **still blocked**: the only executed evidence is the branch restore (`reports/drills/restore-branch.md`). Dump restore, encrypted-dump recovery, preview rollback and runtime N-1 need operator inputs this sandbox does not have. Comment added; nothing closed. |
| **#85 ISS-164** | "implementation not started" | Overstated: the incident runbook (severity, first 30 min, on-call, post-incident) **is** in `OPERATIONS.md`. Still open: `docs/operations/incidents/` does not exist (the doc points at it), plus a status page and a test alert. Needs infra + one drill record. |
| **#16 EPIC-011** | duplicate epic docs | Marked the marketing epic as superseded by the storefront one; #16 should be closed as such. |
| **#20 ISS-118** | release gate | Superseded by `.github/workflows/release.yml`, which released `v0.1.1`. Decision needed, not implementation. |

## Not startable in this session (each needs something outside the repo)

| Issue | Blocker |
|---|---|
| #77 ISS-156 RLS | Needs a policy decision on the application role split plus a full-repo write-path audit; not a slice to bolt on beside a feature. |
| #78 ISS-157 | ~~A PR for this is already open: #104~~ — **merged** as `a9c62eb` during this work; no action left beyond closing the issue. |
| #79 ISS-158 observability | Needs a vendor choice (`@sentry/nextjs`) and an external pinger on `/api/ready`; the logger/correlation half is implementable but the AC cannot be closed here. |
| #81 ISS-160 advisories | `npm audit --omit=dev` reports **3 vulnerabilities (1 high, 2 moderate), all via `next@16`'s bundled postcss**. The fix is a minor/major Next upgrade that touches the whole app; it belongs in its own PR with a full Gate-6 run. Dependabot PRs #93/#94/#95/#98/#99 overlap this. |
| #82 ISS-161 CSP nonce | Requires `middleware.ts` nonce plumbing plus a report-only phase and an E2E pass with zero console violations; doable but a full session on its own. |
| #83 ISS-162 ISR | Needs `revalidateTag` wired through every catalog mutation plus a revalidation test; overlaps the design-system work touching the same pages. |
| #84 ISS-163 data-subject rights | New export/deletion/ARCO surfaces + retention jobs; a multi-PR feature. |
| #1 EPIC-010 | Meta-epic; close when its children do. |

## Pre-existing failures seen in the sandbox (not caused by this change)

- 3 MinIO-dependent integration suites (`storage`, `deliverables`,
  `ai-deliverables`, plus the worker route) — no object store available.
- `legal-documents` / `legal-bootstrap` — the preflight's `schema-drift` check
  reports every untracked migration as drift until `drizzle/` is committed.
- `dashboard-sprint0` fails only inside the full-suite run (shared-DB ordering),
  and passes in isolation.
- 360 files repo-wide are not Prettier-clean at `4f1e543`; formatting is not an
  enforced gate here, so only touched files were formatted.

## Addendum (2026-12-06, later the same day — at `5dc98c6`)

Three things in the table above have moved, and the tracker is now able to see
one thing it could not.

**1. `#1 EPIC-010` is no longer untracked.** The row above says "meta-epic; close
when its children do" — correct in intent, but the document it points at was
invisible to the tracker the whole time: `scripts/sync-issue-state.ts` only
walked `docs/planning/issues/`, and epics live in `docs/planning/epics/`. The
epic document existed; the tracker could not see it, so it reported `#1` as an
issue nobody had written a spec for. The script now walks both directories, and
`EPIC-010-post-baseline-hardening.md` carries `- **GitHub**: #1`.

Epics are parsed but deliberately never close: an epic is a container, so there
is no per-epic evidence bundle for a human to confirm, and writing `--apply`
over one would be exactly the auto-close ADR-033 forbids. Enforced twice, in the
planner and again at the only irreversible write.

Parsing epics surfaced a second thing worth naming: **both EPIC-011 documents**
are now reported. That duplicate is already recorded here (§Stale status lines,
`#16`) and retained on purpose per ADR-033 §3, so the reconciler labels each row
with its filename rather than collapsing them and quietly hiding a recorded
finding.

**2. The one issue still untracked is `#125 ISS-213`.** It is not a gap in this
work: the issue body cites
`docs/planning/issues/ISS-213-session-revocation-and-rejection-signal.md`, which
has never been committed, on `main` or any remote branch. It has no assignee, no
label and no comments. Flagging rather than inventing a spec: an agent cannot
write one from an issue body without inventing acceptance criteria, and the
reconciler exists to surface this, not to paper over it.

**3. "Blocked" now says what it is blocked *on*.** The rows for `#60` and `#80`
said "needs a human evidence check" / "still blocked". Both are now stated as
**blocked on owner**, with the specific missing artefact named:

| Issue | Precise blocker | Obtainable here? |
|---|---|---|
| `#60` ISS-130 | One recorded `scripts/upgrade-check.sh` run against a real **downstream** repo | No — no downstream repo exists |
| `#80` ISS-159 | Rollback drill against a real **preview** environment; N-1 needs the `v0.1.2` tag | No — `v0.1.2` exists only as an unpublished draft release, so the tag is absent from the remote |

`#86` ISS-165 and `#88` ISS-167 are the two where the outstanding criterion was
merely *unrun*, not unobtainable, and both have now been run: fresh evidence in
`reports/ISS-165-CI-EVIDENCE.md` and `reports/ISS-167-CI-EVIDENCE.md`, with
ISS-167's "needs a Gate-6 run with Mailpit up" discharged by an actual Gate 6
(47 passed / 1 skipped). Both specs are ready to close on owner sign-off.

Local gates at `5dc98c6` for this re-verification: typecheck 0, lint 0 warnings,
unit **903**, integration 210/213, Gate 6 **47 passed / 1 skipped**,
`audit:settings` pass, hygiene pass. CI is running green again on `main`, so the
"billing-blocked, delegate to the review agent" note in ISS-159 is superseded —
recorded as a dated addendum there rather than deleted, per ADR-033 §3.
