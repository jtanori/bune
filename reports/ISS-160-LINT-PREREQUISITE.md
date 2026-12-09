# ISS-160 — ESLint CLI prerequisite

**Status: Implemented (unverified).** This is only the separately scoped lint
prerequisite for [#81](https://github.com/jtanori/com/issues/81), not the Next.js
or next-intl upgrade and not a resolution of the dependency advisories.

On 2026-12-09, the checked-in lockfile already contained Zod 4 and Drizzle
0.45.4. `npm audit --omit=dev --audit-level=high --json` reported one high
(PostCSS, transitive through Next) and two moderate packages (Next and
next-intl); it did not meet the issue's zero-high criterion. The audit identified
PostCSS advisories GHSA-6g55-p6wh-862q and GHSA-r28c-9q8g-f849 as high.
Existing dated allowances in `.github/audit-allowlist.json` expire 2026-12-31;
they do not make the raw npm audit clean. The dependency-audit CI job and
Dependabot config already exist; CI permits those specific allowances until expiry.

## Change

`npm run lint` uses the ESLint CLI instead of the deprecated `next lint`.
The script selects the same default directories as the installed Next 15 CLI
(`app`, `pages`, `components`, `lib`, and `src`, when present) and the same
JavaScript/TypeScript extensions. This avoids silently omitting a default
directory if one is added later. It does not broaden lint to tests or scripts,
which the previous command did not cover. ESLint configuration is unchanged.
The CLI includes all eight Next 15 default extensions (`.js`, `.mjs`, `.cjs`,
`.jsx`, `.ts`, `.mts`, `.cts`, `.tsx`) and forwards additional arguments to
ESLint. Next 16's ESLint/config migration and compatibility still need their own work.

## Local evidence

- `npm ci`: completed; dependencies installed from the existing lockfile.
- `npm run doctor`: failed: Docker, local env, PostgreSQL, Mailpit and MinIO
  unavailable. `scripts/setup.sh` stopped at the missing Docker check, before
  creating an env file or migrating anything.
- Baseline `npm run verify`: typecheck, lint, catalog, design-system checks,
  and 1,360 unit tests passed; integration tests had database-related failures.
  The run timed out after 240 seconds during integration.
- After the lint change, `npm run lint`, `npm run typecheck`, and
  `bash -n scripts/lint.sh` passed. After review, `npm run lint -- --max-warnings 0`
  passed; a temporary argument-capturing executable confirmed that all eight
  extensions, the selected directory, and the extra arguments reach ESLint.
  `npm run verify` again passed the static
  checks and all 1,360 unit tests, but had database-related integration failures
  and was stopped after 75 seconds. Build and E2E were not reached. No CI run
  for this change is available yet.
- `CI=true npm run db:generate -- --name iss160-drift-check`: no schema changes;
  `git status --short -- drizzle/` was empty.

The full Next/next-intl upgrade must be verified with the required PostgreSQL,
Mailpit, MinIO, browser and CI gates before closing #81. Do not infer runtime or
provider compatibility from the lint-only change.
