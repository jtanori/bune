# ISS-206 — Theming prompts and docs rewrite

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.
- **Epic:** EPIC-014
- **Source:** DS-L01, DS-L02
- **GitHub**: #112
- **Status**: Done — prompts and documents rewritten on `arena/6bedfb9b-com`, 2026-12-08. Local evidence is in `reports/ISS-206-LOCAL-EVIDENCE.md`; the `Full System Verification` job (typecheck, lint, settings audit, unit, live integration, build, Playwright, evidence hygiene, themed E2E) passed on the rebased branch (run 48158237715). **AC-04 was amended by owner decision** to the executed Verification block because the cited `PROCESS-INTEGRATION.md` §12 does not exist; see _Implementation record_ and #112.

## Problem

The four prompts describe a contract that does not exist (`secondary`, `background`, `surface` as separate tokens; no completeness/contrast/validation). Documentation teaches inline `style={{ var(--…) }}` and claims WCAG compliance the UI does not yet prove. There is no component-build or audit prompt.

## References

- `docs/specs/DESIGN-SYSTEM_SPEC.md` — authoritative token/component/surface contract
- `docs/adr/ADR-034-component-surface-token-architecture.md` — decision
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` — findings and evidence
- `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md` — no-duplicate preflight and recipes
- `docs/specs/COMPONENT-CATALOG.md` — inventory of record

## Scope

- Replace the six prompts in `docs/prompts/` from the landed prompt set.
- `docs/specs/THEMING_SPEC.md` §5 and slot/screen status.
- `README.md` theming/accessibility/docs index.
- `docs/adr/README.md`, ADR-030, AGENTS matrix.
- Component catalog link and contributing-guide link.

## Out of scope

- Re-running the audit (that is the audit prompt's job).
- Rewriting unrelated domain docs.

## Dependencies

- ISS-200 (naming must be final). Drafting can start earlier.

## Acceptance criteria

- `AC-01`: Every prompt opens with the shared preamble and points at `DESIGN-SYSTEM_SPEC.md` and `COMPONENT-CATALOG.md`.
- `AC-02`: No prompt asks for a token/field that does not exist.
- `AC-03`: Docs match code: palette count, screen implementation status, slot status, WCAG claim.
- `AC-04` (amended 2026-12-08): the cross-file greps in the Verification block below pass. The original text cited a `PROCESS-INTEGRATION.md` §12 that does not exist; the intent — cross-file consistency — is unchanged.
- `AC-05`: `README.md` indexes all six prompts and the catalog/guide.

## Security considerations

Prompts must preserve the legal/checkout invariants and must not instruct agents to bypass CSP or weaken tests.

## Test requirements

- Documentation consistency greps.
- A dry run of the component-build prompt on a trivial atom (review only).

## Verification

```bash
grep -l "DESIGN-SYSTEM_SPEC" docs/prompts/*.md
grep -l "COMPONENT-CATALOG" docs/prompts/*.md
grep -rn "four audits" docs/planning/AUDIT-PROCEDURE.md
grep -rn "all ten.*implement\|10/10.*screen" docs README.md
```

## Required evidence

- Grep output (expected hits and expected empty results).
- Diff summary of the six prompts.

## Documentation updates (ADR-030)

- `docs/specs/DESIGN-SYSTEM_SPEC.md` (token/component/surface sections touched)
- `docs/specs/COMPONENT-CATALOG.md` (regenerated via `npm run catalog:build`)
- `docs/planning/DESIGN-SYSTEM-AUDIT.md` (dated addendum for resolved `DS-*`)
- `docs/planning/ISSUES.md` and the GitHub issue body
- `docs/prompts/*` (all six)
- `README.md` docs index

## Implementation record (2026-12-08)

**Delivered.** Six prompts rewritten with one shared preamble (AC-01); pack/field names restricted to
the shipped `ThemePack`/`ThemePreset` shapes (AC-02); `THEMING_SPEC.md` rewritten with a shipped-status
table and screen/slot/screen-status honesty (AC-03); README theming + accessibility claims corrected and
all six prompts, the catalog, the guide, and the audit indexed (AC-05); ADR-016 amended, ADR-030 and the
`AGENTS.md` matrix updated, `docs/adr/README.md` and `AUDIT-PROCEDURE.md` §7 corrected.

**AC-04 amendment (owner decision, 2026-12-08).** `docs/planning/PROCESS-INTEGRATION.md` does not exist
in the repository or in its history, and no file of that name is referenced anywhere in the tree. The
Verification block of this spec was run instead; its outputs are in `reports/ISS-206-LOCAL-EVIDENCE.md`.
Of the four greps, one is an *expected-empty* check (`four audits`, `exit=1`); the other three match by
design — the two prompt searches must find all six files, and the overclaim search necessarily matches
its own pattern in this spec. AC-04 is amended to this Verification block; the intent — cross-file
consistency greps — is satisfied.

| Check | Result |
|---|---|
| `grep -l "DESIGN-SYSTEM_SPEC" docs/prompts/*.md` | 6/6 files |
| `grep -l "COMPONENT-CATALOG" docs/prompts/*.md` | 6/6 files |
| `grep -rn "four audits" docs/planning/AUDIT-PROCEDURE.md` | no hits (exit 1) — the phrase is now "the four behavioural audit documents" |
| `grep -rn "all ten.*implement\|10/10.*screen" docs README.md` | only this spec's own Verification block |

**Dry-run review.** `reports/ISS-206-DRY-RUN-REVIEW.md` (review only; no component built).

**Review follow-up.** CodeRabbit's first pass raised six inline findings; four were real and fixed
(ADR-016/ADR-034 status consistency, the `atelier-sample` default requiring `themePacks`, FAQ/About/
Contact overrides losing fallback-only content, and unannotated pack exports not being typechecked), one
was fixed differently (the prompts now require `npm run verify` **and** a CI run rather than accepting
skipped stages), one was fixed by making the audit prompt read the next unused section number.

A second pass raised eight more, all verified against the code and fixed:

| Finding | What the code actually does | Fix |
|---|---|---|
| `cyber-modern` light primary wrong | light is `#047857`, dark is `#10b981` | palette corrected |
| Standalone preset listed only in `BUNDLED_THEME_PRESETS` | `getThemePreset()` reads `THEME_PRESETS` + registered packs only; `tests/unit/theming.test.ts:19` pins the core keys | §4 step 3 added |
| Screen packs registered in the theme registry | `BUNDLED_THEME_PACKS` and `BUNDLED_SCREEN_PACKS` are separate | runtime section names both |
| Unknown `activeTheme` "produces a warning" | `getThemePreset()` returns `minimal-mono` first, so the layout logs nothing | docs state the silent fallback |
| Import "validates component values" | `null` is an object and passes the slot check | §6.3 states the shallow check |
| Dry-run link `../prompts/…` from `reports/` | resolves under `reports/prompts/` | `../docs/prompts/…` |
| Dry-run says `border-width-1` | `Separator` emits `border-t-control`/`border-l-control` | `border-width-control` |
| Dry-run says decorative renders a div with `role` | `!decorative` renders `<hr>`; decorative is `aria-hidden` | wording corrected |

**Coordination with ISS-210.** `README.md`, `AGENTS.md`, and `docs/guides/DESIGN-SYSTEM-CONTRIBUTING.md`
are ISS-210-owned surfaces; this change edited all three. The edits are additive and restricted to
design-system status/link accuracy — no catalog generation, manifest content, template wording, or
Doc-Touch row semantics were changed. ISS-210 merged separately: `commerce-screen-defaults.tsx` and
`surface-state.tsx` are now in the manifest, and `tests/unit/component-catalog.test.ts` exists.

**Left as findings, not fixed here** (recorded in `DESIGN-SYSTEM-AUDIT.md` §18): missing
`scripts/audit/design-system.ts` and the broader static gates; silent unknown `THEME_PACKS` ids;
absent integration/e2e design-system tests; `toFixed` money in the editorial sample pack; repo-wide
`format:check` red (`ISS-214`). The manifest and component-catalog gaps were closed by ISS-210.

## Completion checklist

- [x] AC-01, AC-02, AC-03, AC-05 pass with captured evidence
- [x] AC-04 — amended by owner decision to the executed Verification block; the cited `PROCESS-INTEGRATION.md` §12 does not exist
- [x] CI green on the branch: `Full System Verification` (typecheck, lint, settings audit, unit, live
      integration, build, Playwright, evidence hygiene, themed E2E) passed on run 47978896112, after the
      `main` merge that resolved the `THEMING_SPEC` / `DESIGN-SYSTEM-AUDIT` conflicts
- [x] No tests, types, or lint weakened to pass
- [x] Doc-Touch Matrix rows updated in the same commit
- [ ] Issue state updated only after evidence is attached
