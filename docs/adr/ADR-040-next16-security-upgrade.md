# ADR-040: Next.js and next-intl security upgrade

- **Status:** Accepted — production advisories resolved; full CI (static, unit, integration, build, Playwright E2E) passed on PR #163 (`d14484a`)
- **Date:** 2026-12-09
- **Issue:** [ISS-160 / #81](https://github.com/jtanori/com/issues/81)

## Context

The locked Next 15 release carried a vulnerable transitive PostCSS, including
GHSA-6g55-p6wh-862q and GHSA-r28c-9q8g-f849. The production audit also reported
a next-intl open redirect. The release requires Node 20.9.0 or newer for Next 16.

## Decision

Upgrade Next to 16.5.1 and next-intl to 4.17.1, keeping the existing App Router,
locale routing and middleware behavior. Next 16 uses Turbopack by default and
requires the automatic JSX runtime. Server actions pass `{ expire: 0 }` to
`revalidateTag` so legal and settings changes expire immediately rather than
adopting stale-while-revalidate semantics. The Next 15 ESLint config and ESLint
8 remain in place temporarily: Next 16's config requires ESLint 9 and introduces
additional React rules that identify existing UI work. Migrating those rules
is separate work, not a reason to suppress them in this upgrade.

## Consequences and verification

The production audit must report zero high and critical findings with no
ISS-160 allowlist entries. The full verification, including real service
integration and browser tests, must pass before this upgrade is considered
verified. That verification passed on PR #163 (`d14484a`). Middleware remains
supported but is deprecated in Next 16; moving it to `proxy` needs separate
review because its runtime and routing are security sensitive. The old ESLint
tooling and development-only advisories remain a maintenance concern and are
not covered by the production audit claim; the deferred advisories are recorded
in `docs/planning/BASELINE.md` with review dates. See
`reports/ISS-160-NEXT16-VERIFICATION.md` for observed results and limitations.
