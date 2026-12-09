# ISS-160 — Next.js and next-intl security upgrade

**Status: Implemented (verified 2026-12-09)** — [issue #81](https://github.com/jtanori/com/issues/81)
was verified by full CI on PR #163 (`d14484a`): Full System Verification (static,
unit, integration, build, Playwright E2E and themed E2E), dependency audit,
schema drift, and migration rehearsal all passed. The local-results table below
is retained as historical context; its environment limitations were superseded
by CI's real PostgreSQL/Mailpit/MinIO services.

## Change and security scope

- Next 16.5.1 pulls PostCSS 8.5.23; next-intl is 4.17.1. The prior locked
  production audit reported one high PostCSS package and two moderate packages.
  `npm audit --omit=dev --audit-level=high` now reports **0 vulnerabilities**.
- The two fixed PostCSS high-advisory allowances were removed. The production
  dependency-audit checker passes with an empty allowlist. This is not a claim
  that development dependencies have no findings: the full `npm audit` reported
  10 moderate and 2 critical dependency findings, including Vitest/tinypool.
  Those are outside the production-only acceptance criterion and still need
  separate assessment.
- Zod 4 and Drizzle 0.45.4 were already in the base lockfile. The existing
  ESLint 8 and Next 15 lint configuration remain in use; the Next 16 lint config
  requires ESLint 9 and introduces additional existing React rule violations.
  This is explicitly deferred in ADR-040 rather than disabling lint rules.
- Next 16 requires Node 20.9.0 or later; package metadata, setup and doctor
  checks now enforce that floor. Middleware remains functional but Next warns
  that the convention is deprecated; migration to `proxy` is not included.
- Legal and settings actions explicitly expire tags immediately. Unit tests
  check the API arguments, not a real distributed cache's behavior. Vite
  resolves next-intl v4 as bundled ESM for Vitest, and a middleware unit test
  exercises locale negotiation.

## Local results, 2026-12-09

| Check                                                      | Result                                                                                                                                                                                   |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Baseline setup / doctor                                    | Docker absent; setup stopped before creating env files or migrating. Doctor reported missing Docker, local env, PostgreSQL, Mailpit and MinIO.                                           |
| Baseline `npm run verify`                                  | Static gates and 1,360 unit tests passed; stopped after 60 seconds in integration, before upgrade.                                                                                       |
| `npm audit --omit=dev --audit-level=high`                  | Passed, 0 vulnerabilities.                                                                                                                                                               |
| Dependency-audit checker                                   | Passed with empty allowlist.                                                                                                                                                             |
| `CI=true npm run db:generate -- --name iss160-drift-check` | No schema changes; no `drizzle/` changes.                                                                                                                                                |
| `npm run typecheck`, `npm run lint`                        | Passed.                                                                                                                                                                                  |
| `npm run test:unit`                                        | 99 files, 1,363 tests passed.                                                                                                                                                            |
| `npm run build`                                            | Passed using Next 16 Turbopack; middleware deprecation warning.                                                                                                                          |
| `npm run audit:settings`                                   | Passed with existing classification warnings.                                                                                                                                            |
| `npm run verify`                                           | Static gates and all unit tests passed; integration: 276 passed, 10 failed across 8 files. Failures involve unavailable Mailpit/MinIO; build and E2E gates were not reached in this run. |

Integration used a newly initialized, disposable embedded PostgreSQL 19 instance
on local port 5433, with this workspace's migrations and seeds applied. It was
not PostgreSQL 16 from Compose. No Mailpit, MinIO, provider credentials, or
browser were available, and no stubs are claimed as real-service evidence.
Run the unchanged CI suite with PostgreSQL 16, Mailpit, MinIO and Playwright
before merging or closing the issue. A standalone production build passed but
is not a substitute for the full verification run.
