# ISS-125 — Legal document foundation verification

Base: `main` at `17b3182`. Scope: GitHub issue [#52](https://github.com/jtanori/com/issues/52).

**Status: Verification — full CI green; review/merge pending.** Local evidence
below is supplemented by [CI run 47465290149](https://github.com/jtanori/com/actions/runs/47465290149) for implementation commit
`dc3dfc3` in [PR #68](https://github.com/jtanori/com/pull/68). No production
environment, release switch or remote database was changed.

## Full service-backed CI

The run completed successfully. The job/step API confirms **each** of Gates 1–6
and Gate 6b succeeded: typecheck, lint, unit/i18n, real integration, production
build, full Playwright and themed E2E. Full System Verification took **2m45s**.
Migration rehearsal, migration phase and schema drift also passed. The PR check
rollup additionally shows GitGuardian, Vercel and Vercel Preview Comments passing.
The exact source commit is recorded above; later documentation-only commits must
also retain green PR checks before merge.

This pays off the browser/full-service verification requirement below. The local
Mailpit/MinIO limitations remain correctly recorded as environment limitations,
not a substitute for CI or a claim of local universal verification success.

## Local evidence

| Check                                                              | Observed result                                                                             |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                                | PASS, zero errors                                                                           |
| `npm run lint`                                                     | PASS, zero warnings/errors (existing Next CLI deprecation notice remains)                   |
| `npm run test:unit`                                                | PASS, **338 tests / 49 files**                                                              |
| `npx vitest run tests/integration/legal-documents.test.ts`         | PASS, **8 tests** against disposable PostgreSQL **16.11**                                   |
| `npm run db:migrate`                                               | PASS, migration 0007 applied; eight journal entries applied                                 |
| `npm run db:seed:legal` twice                                      | First: **1 settings row, 14 drafts** inserted. Second: **0 / 0** inserted.                  |
| `npm run db:generate -- --name legal_drift_probe`                  | PASS: **No schema changes, nothing to migrate**; no extra migration generated               |
| `scripts/check-migration-safety.ts` with explicit local direct URL | PASS: journal, phase, destructive-op scan, direct URL and **8/8 applied**                   |
| `npm run build`                                                    | PASS                                                                                        |
| `DATABASE_URL=…127.0.0.1:1/unavailable npm run build`              | PASS with a deliberately unreachable database; all six legal routes present in build output |
| `npx playwright test tests/e2e/legal-pages.spec.ts --list`         | Three tests discovered; listing is **not** browser execution evidence                       |
| `git diff --check`                                                 | PASS                                                                                        |

The migration checker intentionally requires an explicit URL for applied-state
verification. Its first invocation without one correctly failed; repeating with
the disposable loopback database's direct URL passed. The seed CLI itself uses
the standard migration URL helper/local default.

Post-seed PostgreSQL inspection:

```text
legal_settings: 1
legal_documents: 14
legal_document_versions: 0 (snapshots begin at publish/review, not seed)
en:    7 draft documents
es-MX: 7 draft documents
```

The eight integration tests additionally prove:

1. Re-seeding preserves owner-edited title/version/timestamp/identity/live mode,
   keeps row counts stable, and does not touch users or products.
2. PostgreSQL rejects a second singleton ID and duplicate key/pack/locale rows.
3. PostgreSQL rejects invalid mode/status/version/JSON shapes.
4. Version inserts work; UPDATE, DELETE and TRUNCATE fail with `append-only`;
   duplicate version numbers and cascading parent removal are rejected.
5. DB content and identity override defaults; SSR HTML contains the resolved
   identity, version and selected row date with no raw tokens or live banner.
6. Live reads retain the published snapshot while the current row is a draft.
7. Empty real tables return visibly marked defaults (temporary canonical table
   copies isolate this test without deleting any existing data).
8. A real refused connection produces a draft fallback and fails readiness
   closed; no database call is mocked.

All tests roll back fixture transactions, including history snapshots, without
disabling the immutability triggers.

## Rendering evidence

The DB override test renders `LegalDocumentView` using the real repository result
and asserts these HTML/visible fragments:

```html
<h1 ...>Published privacy notice</h1>
<time datetime="2026-11-28T10:30:00.000Z">2026-11-28</time>
<span data-testid="legal-version">base/privacy/en@5</span>
```

The fixture text resolves the merchant/address/phone/contact/privacy tokens.
`data-testid="legal-draft-banner"` is absent for that live published document,
present in demo mode, and present for a draft fallback even when a theme replaces
the Privacy screen. Stored script/image markup is escaped in the SSR unit test.
Dates are selected from data, not `2025-02-01` or the page request time.

## Negative-path proof

Temporarily removed the live-draft selection guard in `bundle.ts` and ran:

```text
npx vitest run tests/unit/compliance-registry.test.ts
FAIL: does not expose a live draft without published history
1 failed | 13 passed
```

Restoring the guard returned the suite to green. The probe was removed before
committing. This demonstrates the publication regression test can actually fail.

The migration-scanner fixture also checks both forms of a regression: appending
an actual TRUNCATE after a valid trigger declaration (with or without a Drizzle
statement separator), and placing TRUNCATE inside a function body. Both remain
detected/blocked; the non-destructive trigger declaration alone passes.

## Baseline limitations and CI requirement (now verified above)

`bash scripts/verify.sh` was run before and after implementation. After the change:
Gates 1–3 pass; Gate 4 is **121 passed / 8 failed (36 files)**. The same eight
Mailpit/MinIO-dependent tests failed at baseline (**113 passed / 8 failed**).
No new integration failure was introduced and no mock replaces these services.
See `docs/planning/BASELINE.md` for exact affected suites.

Because Gate 4 aborts, the local universal script does not reach build/Playwright.
Builds were run separately as recorded above. CI must execute real service-backed
integration, production build, all browser tests, themed E2E, migration checks
and GitGuardian. The PR body/check links provide that run-specific evidence; an
issue is not Done merely because code and local tests exist.

## Acceptance mapping

- LEG-AC-01/08/09: generated schema/migration + real DB integration/CLI evidence.
- LEG-AC-02/05/06: registry, interpolation and shared readiness unit tests.
- LEG-AC-03: six thin server routes, footer-link static tests; browser CI required.
- LEG-AC-04/07/11: SSR + DB selection tests, unreachable DB/build checks;
  browser CI also checks banners/dates for every route/locale.
- LEG-AC-10: server-only boundary, client footer DTO and static regression tests.
- LEG-AC-12: ADR-018/032, compliance domain, page/theme specs, architecture/domain
  map, README, env/doctor guidance, integration prompt and planning records updated.

Owner editor/publishing actions, Mexico pack, consent persistence, the release
checker and communications are deliberately not claimed here (ISS-126/127).
