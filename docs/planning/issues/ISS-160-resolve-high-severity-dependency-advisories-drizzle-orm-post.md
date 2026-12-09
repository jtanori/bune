# ISS-160: Resolve high-severity dependency advisories (drizzle-orm, postcss, zod, next-intl)

> **Historical scratch (issue closed; ADR-037).** GitHub is the record. This file
> is kept for reference only; do not treat it as current status or an instruction set.

- **Issue**: ISS-160
- **Status**: Implemented (verified 2026-12-09) — Next 16.5.1 and next-intl 4.17.1 landed in PR #163 (`d14484a`); production audit is zero high/critical with an empty advisory allowlist. Zod 4 and drizzle-orm 0.45.4 were already current.
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P0 — `security`
- **Subsystem**: `package.json`, `package-lock.json`, `src/infrastructure/db/**` (drizzle API surface), `src/modules/**` (zod), `next.config.ts`, `.github/workflows/ci.yml`
- **GitHub**: #81 — https://github.com/jtanori/com/issues/81
- **Depends on**: None; conflicts with in-flight drizzle/zod worktrees
- **Blocks**: ISS-156 urgency (SQLi + no RLS)
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-SEC01**: `npm audit --omit=dev` on 2026-12-05 reports 3 high and 2 moderate production advisories:

| Package | Severity | Advisory | Fix |
| --- | --- | --- | --- |
| `drizzle-orm` | high | SQL injection via improper escaping | 0.45.4 (semver-major) |
| `postcss` | high | XSS via unescaped `</style>` | via `next` 16.5.0 (semver-major) |
| `zod` | high | memory exhaustion on oversized input | 4.6.7 (semver-major) |
| `next-intl` | moderate | open redirect | 4.16.3 |
| `next` | moderate | via postcss | 16.5.0 |

`BASELINE.md` records the pre-existing 17 advisories (incl. dev) as out of scope for ISS-125; the drizzle-orm SQLi is the material change — combined with the absence of RLS (G-A01), an injection reaches every table.

## Scope

### Sequencing (one major per PR, each gated)
1. **zod 4** — highest call-site count. Codemod + `tsc`; watch `.default()` semantics, error shape (`.issues`), and `z.input/z.output`.
2. **drizzle-orm 0.45.4** (with `drizzle-kit`) — regenerate migrations, confirm zero schema drift, re-run integration suites.
3. **next 16 + next-intl 16-compatible** — `next lint` is removed in 16 (migrate to the ESLint CLI first), `params`/`searchParams` already awaited, check `next-intl` API changes.
4. **postcss** — resolved by the Next upgrade; verify no custom PostCSS config regressions.

### Guardrails
- CI gains `npm audit --omit=dev --audit-level=high` (fix 01) so a regression blocks the PR.
- Dependabot (fix 01) keeps patch/minor current; majors stay manual.
- Each PR: `npm run verify` + E2E, no mixed concerns.

### If a major blocks
- Pin with a documented exception in `BASELINE.md` including the advisory id, exploitability assessment, and a review date; do not silently ignore.

## Acceptance criteria

- [x] `npm audit --omit=dev` reports zero high/critical. — Verified on PR #163: `npm audit --omit=dev` reports 0 vulnerabilities.
- [x] `npm run verify` green (all 6 gates) on the final combined lockfile. — CI Full System Verification passed on PR #163 (`d14484a`), including Playwright E2E and the themed E2E gate.
- [x] `npx drizzle-kit generate` reports no schema drift after the drizzle upgrade. — CI Schema drift job passed; drizzle-orm was already 0.45.4.
- [x] CI `dependency-audit` job blocks on high. — `scripts/check-dependency-audit.ts` fails high/critical with no `continue-on-error`; `.github/audit-allowlist.json` is now empty.
- [x] Any deferred advisory has a BASELINE.md entry with assessment + review date. — Dev-only Vitest/tinypool criticals recorded under "Deferred dependency advisories (2026-12-09)".

## Verification level

CI (all gates) + Security Gate

## Tracker

ADR-037 retired `sync-issue-plans.ts`; the GitHub issue body is the system of record. This file is scratch and may be archived when the issue closes.

<!-- synced-by: sync-issue-plans -->
