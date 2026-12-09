# ISS-203 combined closeout review — 2026-12-08

## Current disposition

**Local acceptance review and current branch CI pass; PR #154 remains open for
owner closeout review.** Admin surface implementation was integrated through PRs
#134, #138 and #141; PR #151 / ADR-039 later bounded and measured admin
pagination, and PR #142 updated the surrounding design-system documentation.
This branch adds a browser assertion for the actual DensitySwitch interaction and
refresh persistence, plus shared page-template wrappers for product creation and
setup. #109 remains open; no issue state was changed. Deep-offset measurement is
resolved by [ADR-039](../adr/ADR-039-admin-pagination-work-bound.md) and closed
issue [#144](https://github.com/jtanori/com/issues/144).

The initial review of merged PRs #134/#138 found AC-02 incomplete despite passing
component tests. The historical findings and corrections are retained below;
the current worktree evidence is in the [final re-verification
addendum](#current-worktree-re-verification--2026-12-08). See the [complete
inventory and explicit exceptions](./ISS-203-LIST-INVENTORY.md).

Historical base reviewed: `6af03b59fba18fcc7f3a17c08c1f0f21f21ffbd0`; earlier
implementation evidence was for `arena/54afbce6-com`, not the original merged CI.

## Acceptance matrix

| Criterion                                            | Result | Evidence / qualification                                                                                                                                                                                                                                                 |
| ---------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-01 — one shell, prop-supplied role-aware nav      | PASS   | One shell in the admin layout; all 24 screen pages use `AdminTemplate` (product-create/setup wrappers have unit assertions; bookings is a redirect alias). Routes keep authorization; shell fixture and import-boundary tests pass.                                      |
| AC-02 — list states, pagination, stable table        | PASS   | Actual pager loading, query-specific independent offsets, transient retry recovery and missing-detail HTTP 404 pass locally and in current PR #154 Full System Verification (run 48176754887). See pagination cap limitations in ADR-039 and the current evidence below. |
| AC-03 — collaborators never receive totals/subtotals | PASS   | Collaborator operational DTO mapping and route guards preserved. New paginated DTO tests assert assignment scope and absence of `totalInCents`/`subtotalInCents`; existing collaborator integration and ops browser tests pass. Slots alone would not establish opacity. |
| AC-04 — global compact density                       | PASS   | Existing provider/root attribute/token path unchanged; surface and browser theme-token tests pass.                                                                                                                                                                       |
| AC-05 — fixture/slot tests                           | PASS   | Surface suite: 65 admin/account contract tests, 18 static/integration-contract checks, 5 setup badge tests; 88 total.                                                                                                                                                    |
| AC-06 — zero palette utilities across combined scope | PASS   | Combined gate includes all admin TSX, login/register, account and supporting components without Stream A exclusions. New boundary/pager/queue-health files are included; palette, hex and dark-variant checks pass.                                                      |
| AC-07 — page size/extraction                         | PASS   | Every checked page remains within 250 lines. Queue-health markup extracted to a route-adjacent presentation organism rather than weakening the gate.                                                                                                                     |

## Implementation decisions

- Page size 25, fetch 26 as a next-page lookahead; only 25 are rendered. SQL
  `LIMIT`/`OFFSET` applies before row rendering and, for relational queries,
  before loading each page's nested relations. Sort keys include unique IDs.
- Invalid, repeated, non-positive, unsafe or excessively large page values
  normalize to page 1. Beyond-last pages show the existing empty state and a
  previous link, not a false success or unreachable dead end.
- Product q/type/archived and order q/status now run in SQL. Search is a
  case-insensitive literal substring (escaped LIKE wildcards); order search
  preserves customer-email/guest-email fallback. Existing session/customer
  predicates remain in SQL. Submitting filters or changing tabs resets paging.
- Pagers preserve filters, locale and other independent page parameters, but
  discard transient mutation feedback (`error`/`updated`). `AdminDataTable`
  remains untouched: every footer is built in the route using `_pagination`.
- Browse routes use the existing `AdminStateRegion` loading contract and a
  query-keyed Suspense boundary so changed pages/filters also show pending UI.
  Dashboard previews have a page-local boundary; LLM costs has local loading.
  The admin error boundary renders generic translated copy and a retry action;
  query errors propagate to it, never becoming empty arrays or leaking SQL.
- **Do not add root admin `loading.tsx`:** an initial attempt changed owner-only
  `notFound` responses into streamed HTTP 200 responses. Full browser tests
  caught this. Loading is scoped to browse routes/the dashboard page instead;
  existing setup/legal/compliance denial status assertions pass unchanged.
- Existing card-list layouts (contact/collaborator lists) remain card lists;
  table lists retain caption/column/row/empty/footer contracts. No new surface
  props, fetching inside surfaces, or client-side list fetching were added.

## Per-route evidence

`U` = `tests/unit/admin-list-pagination.test.tsx` (47 tests, real Drizzle SQL
builder with a proxy executor); `I` =
`tests/integration/admin-list-pagination.test.tsx` (16 tests, real PostgreSQL);
`B` = `tests/e2e/admin-list-pagination.spec.ts` (3 real-browser tests).
All full browse routes have scoped loading/query boundaries and share the
recoverable admin error boundary. Empty handling remains in the existing table
or empty-state contract.

| Route / list                                          | Window and filter contract                                        | Evidence                                                                                                                                                                                                 |
| ----------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| products                                              | `page`; SQL q/type/archived, createdAt/id                         | U predicates/windows/denial/failure; I 25+2 disjoint pages, literal search, empty/out-of-range; B next/filter-reset/empty and real blocked-query loading                                                 |
| orders                                                | `page`; SQL q/status on customer join, createdAt/id               | U predicates/windows/denial/failure; I 25+2 with unrelated status excluded; B next/filter-reset/empty                                                                                                    |
| customers                                             | `page`; customer role + email SQL predicate, createdAt/id         | U predicate/window/denial/failure; I 25+2                                                                                                                                                                |
| users                                                 | `page`; createdAt/id                                              | U window/denial/failure; I 25+2, owner-role governance controls unchanged                                                                                                                                |
| inventory                                             | `page`; sku/id, nested product/stock relations                    | U window/denial/failure; I 25+2 variants (not duplicate joined rows)                                                                                                                                     |
| jobs failed / recent                                  | independent `failedPage` / `page`; createdAt/id                   | U independent offsets and failure; I both lists' disjoint 25+2 pages; complete grouped health summary remains unpaged                                                                                    |
| sessions                                              | `page`; when/collaborator/status/from/to SQL predicates, start/id | U SQL predicates/window/denial/failure; I 25+2; B real query rejection, generic error, retry control and return to valid list; existing session-filter browser tests pass                                |
| newsletter                                            | `page`; createdAt/id; full CSV export unchanged                   | U window/denial/failure; I 25+2; existing export integration/browser tests pass                                                                                                                          |
| deliverables generated / failed jobs                  | independent `page` / `failedPage`; createdAt/id                   | U independent offsets/failure; I generated and failed collections page; existing download/retry service boundaries unchanged                                                                             |
| contact                                               | `page`; normalized status SQL predicate, createdAt/id             | I disjoint 25+2, `all` includes spam while `open` excludes it; fixes pre-existing all-tab normalization bug                                                                                              |
| customers/[id] histories                              | independent `ordersPage` / `sessionsPage` / `filesPage`           | I two histories on page 2 while the third stays page 1, links preserve all three parameters; customer scope unchanged                                                                                    |
| my-orders / my-sessions                               | `page`; collaborator-scoped SQL windows                           | I two remaining rows on page 2; DTO has no totals/subtotals and no unassigned orders                                                                                                                     |
| my-calendar exceptions                                | `page`; start/id; whole-week form not paginated                   | I 25+2 dated exceptions; all seven days' editor fields remain on both pages                                                                                                                              |
| dashboard / llm-costs previews                        | explicit bounded-preview exceptions                               | Dashboard visible stock preview 20 and recent orders 20, labelled with browse links; stock KPI still uses full input. LLM service retains ranked top 5. Existing dashboard/ops/theme browser tests pass. |
| order constituents / product editor / finite settings | explicit detail/editor exceptions                                 | No history truncation added, no partial editor submission introduced; existing order-detail/form/setup/legal browser suites pass.                                                                        |

## Earlier local verification record (prior implementation snapshot)

Runner: Arena sandbox, Node/locked npm dependencies; 2026-12-08 UTC. These results
are retained for provenance from an earlier implementation snapshot; use the
current-worktree evidence in the final re-verification section below for
acceptance and CI status. Commands ran separately; this does not claim that
`npm run verify` was executed.

| Check                                                                                          | Result                                                   |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `npm run typecheck`                                                                            | PASS                                                     |
| `npm run lint`                                                                                 | PASS                                                     |
| `npm run audit:settings`                                                                       | PASS (existing classification warnings)                  |
| `npx vitest run tests/unit`                                                                    | PASS — 1,258 tests / 90 files                            |
| `npx vitest run tests/unit/surfaces`                                                           | PASS — 88 tests / 3 files                                |
| `npx vitest run tests/integration`                                                             | PASS — 231 tests / 47 files                              |
| `npm run build`                                                                                | PASS                                                     |
| `npx playwright test --config=playwright.local.config.ts`                                      | PASS — 61 passed, 1 theme-override skip in no-pack build |
| Earlier standalone themed-pack browser smoke (not this worktree's `scripts/verify.sh` Gate 6b) | PASS — 1 test in that recorded run                       |
| Changed-file Prettier check / `git diff --check`                                               | PASS / PASS                                              |
| `npm run catalog:check` / `npm run theme:check`                                                | PASS / PASS                                              |
| `npm run evidence:check`                                                                       | PASS (existing legacy provenance warning)                |

Infrastructure: disposable embedded PostgreSQL 19 on port 5543, migrated and
seeded locally; repository Mailpit HTTP stub on 8026 and s3rver S3-compatible
stub on 9002; npm-distributed Chromium 158 with the gitignored standalone local
Playwright config. These are real SQL/browser runs but not PostgreSQL 16,
Mailpit/SMTP, or MinIO parity. Hosted PR CI with those services is recorded in
the current-worktree re-verification below. Toolchains/data are ignored under
`.cache/` or outside Git. No production/shared database was touched.

Initial verification attempts exposed missing seed/storage/mail configuration,
a cross-file Vitest module-cache interaction, overly specific new browser
selectors and a streamed-segment readiness race, and the root-loading HTTP-status regression described above. These
were resolved, not skipped or hidden by loosening existing tests. The new route
integration test resets its module cache to avoid binding later action tests to
its request-context doubles. Browser recovery assertions use the existing
`waitForStreamedContent` helper before checking uniqueness, rather than hiding
persistent duplicates with `.first()` or `:visible`. The pre-existing React `invalid={false}` warning
still appears; no atom redesign was folded into this work.

## Historical merged CI (not current-branch CI)

- PR [#134](https://github.com/jtanori/com/pull/134), merge
  `c01be198340a6358abea3312a23696e4b3abfc1b`: [run 47943040901](https://github.com/jtanori/com/actions/runs/47943040901).
- PR [#138](https://github.com/jtanori/com/pull/138), merge
  `d87e1f02031d71f2583afd6f1f3bdef1004caf84`: [run 47959658855](https://github.com/jtanori/com/actions/runs/47959658855).
- GitHub job-step API confirmed both passed Gates 1–7, 2b and 6b, plus successful
  schema/migration/security/dependency/linkage check rollups. CodeRabbit was
  skipped/cancelled, not a successful review. Raw log download was blocked by
  sandbox host restrictions. Those runs supported the initial review, but did
  not prove AC-02; only component footer/state fixtures existed then.
- Stream B's old palette remainder is historical: #134 corrected its Stream A
  baseline to 121, superseding 86; #138 enabled the combined zero-palette gate.

## Closeout guard

Historical merged CI alone is insufficient to close #109; PR #154 branch CI is
recorded below. Owner acceptance and review of the explicit preview/editor
exceptions remain required before issue closure. No GitHub issue state has been
changed, and the overall completion/doc-touch checklist remains open pending
that closeout review.

## Follow-up verification after main merge — 2026-12-08 UTC

Runner: this sandbox on `arena/54afbce6-com`, working-tree correction over
`6f8f09a`; the implementation commit records these changes. Services and fidelity
limits are as described above (PostgreSQL 19, S3/mail stubs, Chromium 158).

| Command / check                                                              | Result (exit 0 unless noted)                       |
| ---------------------------------------------------------------------------- | -------------------------------------------------- |
| `npm run typecheck`, `npm run lint`                                          | PASS                                               |
| `npx vitest run tests/unit`                                                  | PASS: 1,262 tests / 92 files                       |
| `npx vitest run tests/integration`                                           | PASS: 242 tests / 48 files                         |
| `npm run build`                                                              | PASS, standard production build                    |
| `npx playwright test --config=playwright.local.config.ts`                    | PASS: 64 passed, 1 expected no-pack theme skip     |
| `THEME_PACKS=atelier-sample npm run build` then themed override browser test | PASS: separate build and 1 browser test            |
| `catalog:check`, `theme:check`, `evidence:check`, `audit:settings`           | PASS; existing provenance/settings warnings remain |

Per-route correction evidence:

- Products pager: mounted-list Link click under real DB lock displays loading;
  prefetch disabled and no page-2 request before click; release yields page 2 rows.
- Products retry: isolated migrated DB table is reversibly renamed; retry after
  restoration sends a fresh RSC request and renders products. No production fault hook.
- Customer/order/product-edit details: isolated production browser asserts missing
  records HTTP 404 and existing records HTTP 200. Customer existence is checked
  before the query-keyed history boundary; ancestor list loading files removed.
- Jobs/deliverables: real SQL fixtures with distinct failed/nonfailed records assert
  each collection at page=1/failedPage=2 and the reverse, plus both pager URLs.
  Unit assertions associate offsets with predicates/tables. Temporarily swapping
  Jobs offsets produced exactly one failing test (exit 1); source restored and
  full unit suite passed. Pre-fix recovery/status tests failed 2/3 as expected.
- Users: merged global/per-user session revocation remains reachable, including
  empty-table states; existing admin browser and integration checks pass.
- UI/domain doc-touch files, applicable component/integration prompts, manifest
  metadata and generated catalog updated; frozen surface API unchanged.

The first full integration run exposed cached action imports in
`dashboard-sprint0.test.ts`: four tests failed together but all eight passed alone.
A hoisted module reset binds its own auth/navigation doubles in the shared pool;
the full 242-test rerun passes without skipping tests or changing production code.
Historical CI on `9ebce9f` is not evidence for this integration result; current
PR #154 CI is recorded in the final re-verification section below. No issue
closed and no review discussion was resolved by this historical evidence update.

## Final trivial finding — Users redirect status

Verified after CodeRabbit approval on `e3099c9`: collaborator GET `/en/admin/users`
returned HTTP 200, not 307. Moved `users:manage` authorization outside the list
boundary and removed Users route loading; the authorized subtree receives only
`canManageOwners` for presentation. Queries and revocation actions are unchanged.
Production browser test uses a real isolated collaborator session and disables
redirect following, asserting HTTP 307 and Location `/en/admin`. Pre-fix test
failed with 200; corrected production build passes all four recovery/status tests.
Focused unit/surface/real-DB integration: 152 passed. Current PR #154 full-gate
CI passed in run [48176754887](https://github.com/jtanori/com/actions/runs/48176754887);
the user-authorized squash merge and #109 closure still require owner acceptance.
#109 is not auto-closed.

### Same-root-cause follow-up across capability-gated lists

CodeRabbit's subsequent review identified Jobs/LLM Costs using the same pattern.
A production negative-control GET for Jobs reproduced HTTP 200. Applied the Users
pattern to all newly wrapped capability-gated browse lists and kept LLM Costs
loading local after its guard. Extended the real isolated collaborator-session
test across all eleven routes: users, jobs, llm-costs, products, orders, customers,
inventory, newsletter, deliverables, sessions and contact. All return HTTP 307
with original destinations. Authorized SQL queries/filters/windows and recovery
remain inside local data boundaries; authorization still belongs to each route.

## Current worktree re-verification — 2026-12-08

Runner: Arena sandbox, Node 22.22.3 / npm 10.9.8, branch
`arena/55dd4c6c-com` based on `9f61350b65f7336b6577ce57510ae6e9a3557045`.
Worktree changes add the density-control browser regression in
`tests/e2e/admin.spec.ts` and migrate the product-create and setup screen bodies
to `AdminTemplate`, with unit assertions for both wrappers. The rest of the admin
surface implementation was integrated by PRs #134/#138/#141. PR #151 supplies
the measured page-depth bound and indexes.

### Local environment and fidelity

- `npm ci` passed (476 packages installed; npm reported 15 existing audit findings:
  12 moderate, 1 high, 2 critical). No dependency was added to the repository.
- `npm run setup` exits 1 at `docker not found` before creating `.env.local`;
  `npm run doctor` exits 1 with seven expected Docker, `.env.local`, PostgreSQL,
  Mailpit and MinIO failures. `.env.local` remained absent and untouched.
- For the real DB integration and production-browser gates, a fresh disposable
  embedded PostgreSQL 19.0 cluster ran on loopback port 5543. The new `commerce`
  database was migrated and seeded. Mailpit HTTP stub (8026), an S3-compatible
  service stub (9002), and npm-distributed Chromium 158.0.8127.0 were used.
  These establish real SQL/browser behavior, but are not PostgreSQL 16, Mailpit /
  SMTP, MinIO, or CI-browser parity. No shared or production database was used.
- The first grouped Playwright attempt omitted the database environment from the
  test runner and failed fixture setup against its default `localhost:5433`.
  Re-running with the same explicit disposable DB environment as the app passed;
  this was harness configuration, not an application failure. The standalone
  `playwright.local.config.ts` is gitignored and was not committed.

### Acceptance evidence

| Criterion                                          | Local result | Reproducible evidence                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 — one shell and prop-supplied role-aware nav | PASS         | `tests/unit/surfaces/admin-contract.test.tsx` checks shell regions, prop navigation and absence of a role prop; `palette-gate.test.ts` checks the presentation import boundary.                                                                                                                                                        |
| AC-02 — list states, pagination and stable table   | PASS         | `tests/integration/admin-list-pagination.test.tsx` (17 tests on live PostgreSQL); the full browser suite exercises list loading, recovery, missing-detail 404, next/filter reset and error states. `MAX_PAGE=40_000` and its visible cap are tested in `tests/unit/admin-list-pagination.test.tsx`; measured query work is in ADR-039. |
| AC-03 — collaborator revenue opacity               | PASS         | Focused real-DB run of `tests/integration/admin-list-pagination.test.tsx` and `tests/integration/collaborators.test.ts`: 19/19 passed, including assigned-only operational DTOs without `totalInCents`/`subtotalInCents`.                                                                                                              |
| AC-04 — compact density switch works               | PASS         | New `tests/e2e/admin.spec.ts` test clicks Compact, asserts `<html data-density="compact">`, switch pressed state and cookie, then reloads and asserts persistence. `theme-token-contract.spec.ts` covers compact token geometry.                                                                                                       |
| AC-05 — fixture/slot contracts                     | PASS         | `tests/unit/surfaces/admin-contract.test.tsx`: 65 passed, covering admin/account surface states, regions, footer/state slot overrides and density markup. `setup-nav-badge.test.ts`: 5 passed.                                                                                                                                         |
| AC-06 — zero palette classes                       | PASS         | Static scan and `palette-gate.test.ts`: 0 palette utility occurrences across 69 admin/account/auth-supporting TSX files (issue baseline: 26/28 admin TSX files had palette classes).                                                                                                                                                   |
| AC-07 — page size/extraction                       | PASS         | Static scan: 25 admin `page.tsx` files, 0 above 250 lines. `palette-gate.test.ts` enforces the ceiling.                                                                                                                                                                                                                                |

### Commands and outcomes

| Command                                                                                                                                                                               | Result                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck` / `npm run lint`                                                                                                                                                  | PASS / PASS (zero ESLint warnings or errors)                                                                                                                                              |
| `npm run catalog:check` / `npm run theme:check`                                                                                                                                       | PASS / PASS                                                                                                                                                                               |
| `npm run audit:settings` / `npm run evidence:check`                                                                                                                                   | PASS with existing classification/provenance warnings; no blocking failures                                                                                                               |
| `npx vitest run tests/unit --isolate`                                                                                                                                                 | PASS — 1,337 tests / 95 files                                                                                                                                                             |
| `npm run test:unit` (configured `isolate: false`)                                                                                                                                     | PASS — 1,337 tests / 95 files on rerun; the initial attempt had three `register-role-guard` mock-cache failures, while that file passed alone and the full suite passed with `--isolate`. |
| `npm run test:integration`                                                                                                                                                            | PASS — 249 tests / 49 files against the disposable DB and documented stubs, run before the presentation-only page wrappers                                                                |
| `npm run build`                                                                                                                                                                       | PASS — optimized production build                                                                                                                                                         |
| `LD_LIBRARY_PATH=/tmp/libs-iss203/lib npx playwright test --config=playwright.local.config.ts`                                                                                        | PASS — 66 passed, 1 expected `theme-override` skip; rerun after both page wrappers using the disposable DB and local auth env                                                             |
| `DATABASE_URL=postgres://commerce@127.0.0.1:5543/commerce npx vitest run tests/integration/admin-list-pagination.test.tsx tests/integration/collaborators.test.ts --reporter=verbose` | PASS — 19 passed, including the revenue-opacity contract                                                                                                                                  |
| Static palette/page-size scan                                                                                                                                                         | PASS — 0 palette hits / 0 oversized admin pages                                                                                                                                           |
| `git diff --check`                                                                                                                                                                    | PASS                                                                                                                                                                                      |

`npm run verify` was not invoked as one monolithic command: its default Playwright
config expects the browser download blocked in this sandbox. Type, lint, catalog,
unit, live-integration, build and the no-pack browser suite were run individually
with the documented standalone configuration. The dedicated themed-override E2E
gate was **not run locally**; the full current PR CI run below passed Gate 6b with
`THEME_PACKS=atelier-sample`.

### CI and issue state

Merged PR #141's full verification run [47977601286](https://github.com/jtanori/com/actions/runs/47977601286)
and PR #151's run [48000733124](https://github.com/jtanori/com/actions/runs/48000733124)
concluded successfully. The current `main` push run [48163157115](https://github.com/jtanori/com/actions/runs/48163157115)
passed migration, schema, dependency and secret checks, but its full-system job
was skipped on `main` by the release-gate condition.

PR [#154](https://github.com/jtanori/com/pull/154) branch CI run
[48176754887](https://github.com/jtanori/com/actions/runs/48176754887), on head
`73c10c3`, completed successfully. Full System Verification passed type, lint,
settings/catalog, unit, live integration, production build, standard and themed
Playwright (including Gate 6b with `THEME_PACKS=atelier-sample`), and
evidence-hygiene gates. Migration rehearsal/phase, schema drift, dependency
audit, secret scan, issue linkage, and Vercel preview also passed. The run covers
the density test, shared-template page changes, and the pagination cap
documentation on that head; subsequent closeout wording updates are docs-only.
#109 remains open for owner acceptance; no issue state was changed.

Existing non-fatal React warnings remain: `invalid={false}` on AdminFilterBar and
the submit-only `formAction` warning in Button tests. The first default full-unit
run exposed three `register-role-guard.test.ts` mock-cache failures; that file
passed 9/9 alone, the isolated full suite passed, and a rerun of the default full
suite also passed all 1,337 tests. No types, lint rules or assertions were
weakened, and the transient first failure is recorded rather than hidden.
