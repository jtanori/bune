# ISS-165: Release-evidence hygiene standard and CI gate

- **Issue**: ISS-165
- **Status**: Verification — Gate 7, the standard, the provenance checker and `scripts/capture-evidence.ts` are implemented; the reviewer-commentary rule is decided and recorded; every acceptance criterion is checked. Re-verified after `main` moved to `5dc98c6`: `reports/ISS-165-CI-EVIDENCE.md`. **Ready to close** — remaining step is the owner's confirmation (ADR-033).
- **Epic**: `EPIC-013`
- **Priority**: P2 — `operations`, `security`
- **Subsystem**: `reports/**`, new `docs/operations/EVIDENCE.md`, new `scripts/check-evidence-hygiene.ts`, `.github/workflows/ci.yml`
- **GitHub**: #86 — https://github.com/jtanori/com/issues/86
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

- [x] Zero ANSI escapes under `reports/`.
- [x] `scripts/check-evidence-hygiene.ts` exits 0 and runs as CI Gate 7.
- [x] `docs/operations/EVIDENCE.md` defines required header, forbidden content, naming, redaction-by-omission, review step.
- [x] At least one new bundle demonstrates the provenance header.
  `reports/ISS-165-LOCAL-EVIDENCE.md` and `reports/ISS-167-LOCAL-EVIDENCE.md`
  are both written by `scripts/capture-evidence.ts`.
- [x] Reviewer-commentary rule decided and recorded.
  Allowed only inside a dated `## Review` section; agent narration is banned
  everywhere. The checker flags an empty section.

## Implementation (this change)

- `scripts/capture-evidence.ts` — the missing "capture helper" the scope
  assumed existed. Runs each `--command`, strips ANSI at capture time, records
  `command / revision / runner / date / exit` (worst exit wins), refuses to
  rewrite a published bundle, `--append` for a dated addition, `--dry-run`.
- `scripts/check-evidence-hygiene.ts` — the comment claimed a WARN-only
  provenance reminder that no code implemented (G-EH02 stayed open because of
  it). It now checks the five header fields and empty `## Review` sections, both
  as WARN so a stale historical bundle cannot block a release.
- `reports/LEGACY-EVIDENCE.md` — explicit allowlist for the 25 pre-standard
  bundles. Never retro-edited; a new file here is a reviewable decision.
- `docs/operations/EVIDENCE.md` — "How to capture" and the decided
  reviewer-commentary rule.
- `tests/unit/evidence-hygiene.test.ts` — 11 tests: ANSI stripping, dirty-tree
  revision, runner detection, worst-exit header, block vs warn severities, the
  local-fixture allowance, allowlist behaviour, empty review detection.

**Why the header check is WARN, not BLOCK:** the 25 existing bundles are quoted
by published release notes and cannot acquire a truthful header. Making it
BLOCK would force retro-editing history (forbidden by the standard itself) or a
permanently red gate. New bundles therefore warn, and the allowlist makes the
exemption explicit rather than invisible.

## Completion notes (2026-12-06, at `5dc98c6`)

Re-verified rather than restated. Every AC above is checked and each one is
backed by an executable gate, not prose:

| Claim | Gate | Result |
|---|---|---|
| Zero ANSI escapes under `reports/` | `check-evidence-hygiene.ts` → `evidence-no-ansi` (block) | pass, 46 files clean |
| Checker runs as CI Gate 7 | `.github/workflows/ci.yml` | green on `main` `5dc98c6` |
| Provenance header on new bundles | `evidence-provenance-header` (warn) | pass |
| Reviewer-commentary rule | `evidence-review-section` (warn) | pass, no empty sections |

Fresh capture: `reports/ISS-165-CI-EVIDENCE.md` (28 tests across the hygiene and
tracker scripts, exit 0).

**One honest gap, and it is a limitation rather than unfinished work:** the
header check is WARN, not BLOCK. The 25 pre-standard bundles cannot acquire a
truthful header without retro-editing published history, which the standard
itself forbids. That is a recorded decision (§Implementation), not a defect —
but it means "zero warnings" (as opposed to "zero failures") is not this gate's
guarantee.

## Verification level

CI gate + documentation review

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field.
2. `npx tsx scripts/sync-issue-plans.ts ISS-165 --dry-run` → review.
3. `--apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
