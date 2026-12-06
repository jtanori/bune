# EPIC-011 — Storefront Polish, Headless Readiness & Release Gate

> **Numbering note (2026-12-06).** This is the canonical EPIC-011 document. The
> older `EPIC-011-merchant-growth-features.md` is retained as a superseded
> record (see `BATCH-EXECUTION.md` §2 item 5 and ADR-033 §3).

- **Status**: Open — every child except the release gate is merged; ISS-118 (#20)
  was superseded by the live release workflow (`.github/workflows/release.yml`
  released `v0.1.1`; `reports/V0.1.2-RELEASE-PLAN.md` covers `v0.1.2`). Closing
  this epic requires a decision on #20, not more code.
- **Owner**: merchant team
- **Baseline**: EPIC-010 closed out at `495a061` (main, 2026-12-03)
- **Goal**: finish the marketing/SEO surface, add the headless API + agent contract, grow the
  admin backoffice to daily-driver level, and lock production readiness with a release gate.

## Children

| Issue | File | GitHub | Priority | Status | Notes |
|---|---|---|---|---|---|
| ISS-114 | `issues/ISS-114-marketing-and-seo-features.md` | #15 | P1 | Ready | First actionable child; newsletter table unblocks ISS-117 P3 |
| ISS-116 | `issues/ISS-116-admin-product-prompts.md` | #18 | P2 | Ready | **Blocked on ISS-117 Phase 1** (edit screen + tab container) |
| ISS-117 | `issues/ISS-117-minimal-commerce-dashboard.md` | #19 | P1 | Ready | Re-baselined 2026-12-03 against 12 existing admin routes; blocks ISS-116 |
| ISS-118 | `issues/ISS-118-production-readiness-release-gate.md` | #20 | P1 | Ready | Independent; runs last (release gate) |
| ISS-119 | `issues/ISS-119-headless-api-and-agent-spec.md` | #21 | P2 | Ready | Depends on ISS-113/115 contracts (both Done) |

## Recommended order

1. **ISS-117 Phase 1** (product edit screen, order detail, dashboard/inventory enrichment) —
   biggest operational gap, unblocks ISS-116.
2. **ISS-114** (SEO + newsletter backend) — independent, low cost, unblocks ISS-117 Phase 3.
3. **ISS-116** (Prompts tab) — lands right after ISS-117 Phase 1.
4. **ISS-119** (headless API + spec contract) — needs no UI work; parallelizable with 2-3.
5. **ISS-117 Phases 2-3**, then **ISS-118** (release gate) as the final gate.

## Issue-sync tooling (this epic's PR)

`scripts/sync-issue-plans.ts` (unit-tested, dry-run by default) keeps GitHub issue bodies in
sync with the specs — the drift this epic's reconciliation exists to fix. Run it after every
spec status flip:

~~~bash
npx tsx scripts/sync-issue-plans.ts --all          # dry-run: review the diff report
npx tsx scripts/sync-issue-plans.ts 15 29 --apply  # push synced bodies
~~~

It refuses to overwrite bodies that another agent/human edited outside the tool (drift guard)
unless `--force`, and never touches issue state — closing stays a manual `gh issue close`.

## Tracker reconciliation to execute (same PR or immediately after)

- [ ] Close EPIC-010: all children done or closed on GitHub (#5, #6, #14, #29); flip
      `docs/planning/epics/EPIC-010-post-baseline-hardening.md` Status.
- [ ] EPIC-010 checklist: ISS-113 `[x]`, ISS-114 `[x]` (ISS-114 spec Done-ness aside, its
      child box in EPIC-010 refers to the delivered scope — reconcile during the closure run).
- [ ] GitHub issue bodies for closed issues (#5, #14, #29) are stale pre-implementation text —
      sync via `scripts/sync-issue-plans.ts` before closing where still open (#5/#14/#29:
      #5 and #14 already closed → body sync only, best-effort via `gh issue edit`; #29 close
      with the comment in the ISS-121 spec's Closure plan).
- [ ] ISS-102 (#8): finish AC-2 (slot re-availability integration test) + close or re-scope.
- [ ] ISS-104 (#5): run `test:e2e:theme` with `THEME_PACKS` in one CI run → flip to Done.
- [ ] ISS-105 (#6): sync + close per the spec's Closure plan.

## Evidence standard

Per child: CI run URL with all six gates ✓ (or the documented exception), plus the evidence
named in the child spec's "Required evidence" section. Epic closes when every child spec is
Done and `VERIFICATION-DEBT.md` is empty.
