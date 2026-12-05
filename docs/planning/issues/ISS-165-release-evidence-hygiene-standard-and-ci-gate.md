# ISS-165: Release-evidence hygiene standard and CI gate

- **Issue**: ISS-165
- **Status**: Ready (mechanical fix scripted; review required for the standard)
- **Epic**: `EPIC-013`
- **Priority**: P2 — `operations`, `security`
- **Subsystem**: `reports/**`, new `docs/operations/EVIDENCE.md`, new `scripts/check-evidence-hygiene.ts`, `.github/workflows/ci.yml`
- **GitHub**: — (not yet created; run `gh issue create` then paste the number here)
- **Source**: `docs/planning/GLOBAL-AUDIT.md` §17 / `docs/planning/BATCH-EXECUTION.md`

## Problem

GLOBAL-AUDIT **G-EH01…G-EH04** (§17.3): evidence bundles are quoted in release notes but have no written content standard.

| Gap | Evidence |
|---|---|
| Raw ANSI escapes committed | `reports/baseline/doctor-after-01r{,7,8}.txt` |
| No provenance header | no bundle records command + revision + runner + exit |
| No credential-URL guard | `reports/baseline/env-after-01r8.txt` holds a local fixture URL; the same capture against Neon would commit a live URL |
| No rule for what may appear | the ISS-126 bundle was reviewed manually for reviewer prose, tokens and PII — it passed, but only because someone looked |

Fix 01's gitleaks covers *secrets*; none of the four gaps are secrets, so a
separate checker is needed.

## Scope

- **Scripted (fix 08):** strip ANSI from the three baseline files, add `docs/operations/EVIDENCE.md`, add `scripts/check-evidence-hygiene.ts` and wire it as CI **Gate 7**.
- The checker blocks ANSI and credential-shaped URLs while explicitly allowing the repo's documented `localhost` fixtures (`commerce:commerce@localhost:5433`).
- **Needs review (not scriptable):** the standard's forbidden-content list — decide whether reviewer commentary is banned outright or allowed in a clearly separated `## Review` section, and whether evidence may contain synthetic fixtures only.
- Add the provenance header to *future* bundles via the capture helper; do not retro-edit published bundles (they are historical records).

## Acceptance criteria

- [ ] Zero ANSI escapes under `reports/`.
- [ ] `scripts/check-evidence-hygiene.ts` exits 0 and runs as CI Gate 7.
- [ ] `docs/operations/EVIDENCE.md` defines required header, forbidden content, naming, redaction-by-omission, review step.
- [ ] At least one new bundle demonstrates the provenance header.
- [ ] Reviewer-commentary rule decided and recorded.

## Verification level

CI gate + documentation review

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field.
2. `npx tsx scripts/sync-issue-plans.ts ISS-165 --dry-run` → review.
3. `--apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
