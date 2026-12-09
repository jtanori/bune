# ISS-203 combined closeout review — 2026-12-08

## Current disposition

**Implemented, merged, and CI-verified; closeout complete.**
PR [#141](https://github.com/jtanori/com/pull/141) merged at `0281c42` after the
current-head CI run [47977601286](https://github.com/jtanori/com/actions/runs/47977601286)
passed Gates 1–7, the settings audit, themed Gate 6b, migration/schema/security/
dependency/linkage checks, and CodeRabbit review. The six scoped findings in the
[verified review plan](./ISS-203-PR-141-REVIEW-PLAN.md) are implemented below.
#109 is complete. Deep-offset cost was measured separately and is owned by
[#144](https://github.com/jtanori/com/issues/144) / ADR-039.

The initial review of merged PRs #134/#138 found AC-02 incomplete despite passing
component tests. The implementation evidence below is retained as historical
verification, not proof that the new review findings are resolved.
[Complete inventory and explicit exceptions](./ISS-203-LIST-INVENTORY.md).

Base reviewed: `6af03b59fba18fcc7f3a17c08c1f0f21f21ffbd0`; implementation evidence
is for the working-tree follow-up on `arena/54afbce6-com`. Current-head CI
`47977601286` then exercised the merged implementation at `0281c42`.

## Acceptance matrix

| Criterion                                            | Result                  | Evidence / qualification                                                                                                                                                                                                                                                 |
| ---------------------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AC-01 — one shell, prop-supplied role-aware nav      | PASS                    | Existing layout/shell unchanged. Routes keep authorization; static surface import-boundary and shell fixture tests pass.                                                                                                                                                 |
| AC-02 — list states, pagination, stable table        | PASS                    | Current-head CI [47977601286](https://github.com/jtanori/com/actions/runs/47977601286) passed; actual pager loading, query-specific independent offsets, transient retry recovery and missing-detail HTTP 404 are covered. See follow-up verification below.                                      |
| AC-03 — collaborators never receive totals/subtotals | PASS                    | Collaborator operational DTO mapping and route guards preserved. New paginated DTO tests assert assignment scope and absence of `totalInCents`/`subtotalInCents`; existing collaborator integration and ops browser tests pass. Slots alone would not establish opacity. |
| AC-04 — global compact density                       | PASS                    | Existing provider/root attribute/token path unchanged; surface and browser theme-token tests pass.                                                                                                                                                                       |
| AC-05 — fixture/slot tests                           | PASS                    | Surface suite: 65 admin/account contract tests, 18 static/integration-contract checks, 5 setup badge tests; 88 total.                                                                                                                                                    |
| AC-06 — zero palette utilities across combined scope | PASS                    | Combined gate includes all admin TSX, login/register, account and supporting components without Stream A exclusions. New boundary/pager/queue-health files are included; palette, hex and dark-variant checks pass.                                                      |
| AC-07 — page size/extraction                         | PASS                    | Every checked page remains within 250 lines. Queue-health markup extracted to a route-adjacent presentation organism rather than weakening the gate.                                                                                                                     |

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

## Verification, current implementation

Runner: Arena sandbox, Node/locked npm dependencies; 2026-12-08 UTC. Commands
executed separately rather than claiming an unexecuted `npm run verify` run.

| Check                                                             | Result                                                   |
| ----------------------------------------------------------------- | -------------------------------------------------------- |
| `npm run typecheck`                                               | PASS                                                     |
| `npm run lint`                                                    | PASS                                                     |
| `npm run audit:settings`                                          | PASS (existing classification warnings)                  |
| `npx vitest run tests/unit`                                       | PASS — 1,258 tests / 90 files                            |
| `npx vitest run tests/unit/surfaces`                              | PASS — 88 tests / 3 files                                |
| `npx vitest run tests/integration`                                | PASS — 231 tests / 47 files                              |
| `npm run build`                                                   | PASS                                                     |
| `npx playwright test --config=playwright.local.config.ts`         | PASS — 61 passed, 1 theme-override skip in no-pack build |
| Themed build + `THEME_PACKS=atelier-sample` override browser test | PASS — 1 passed separately                               |
| Changed-file Prettier check / `git diff --check`                  | PASS / PASS                                              |
| `npm run catalog:check` / `npm run theme:check`                   | PASS / PASS                                              |
| `npm run evidence:check`                                          | PASS (existing legacy provenance warning)                |

Infrastructure: disposable embedded PostgreSQL 19 on port 5543, migrated and
seeded locally; repository Mailpit HTTP stub on 8026 and s3rver S3-compatible
stub on 9002; npm-distributed Chromium 158 with the gitignored standalone local
Playwright config. These are real SQL/browser runs but not PostgreSQL 16,
Mailpit/SMTP, or MinIO parity; normal CI remains required. Toolchains/data are
ignored under `.cache/` or outside Git. No production/shared database touched.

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

Do not close #109 from historical merged CI. Current-branch CI and review of the
explicit preview/editor exceptions remain required. No GitHub issue state has
been changed. Overall completion/doc-touch checklist remains open until that
closeout review is performed.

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
New-head CI is required separately; historical CI on `9ebce9f` is not this result.
No issue closed and no review discussion resolved by this evidence update.

## Final trivial finding — Users redirect status

Verified after CodeRabbit approval on `e3099c9`: collaborator GET `/en/admin/users`
returned HTTP 200, not 307. Moved `users:manage` authorization outside the list
boundary and removed Users route loading; the authorized subtree receives only
`canManageOwners` for presentation. Queries and revocation actions are unchanged.
Production browser test uses a real isolated collaborator session and disables
redirect following, asserting HTTP 307 and Location `/en/admin`. Pre-fix test
failed with 200; corrected production build passes all four recovery/status tests.
Focused unit/surface/real-DB integration: 152 passed. Full current-head CI remains
required before the user-authorized squash merge. #109 is not auto-closed.

### Same-root-cause follow-up across capability-gated lists

CodeRabbit's subsequent review identified Jobs/LLM Costs using the same pattern.
A production negative-control GET for Jobs reproduced HTTP 200. Applied the Users
pattern to all newly wrapped capability-gated browse lists and kept LLM Costs
loading local after its guard. Extended the real isolated collaborator-session
test across all eleven routes: users, jobs, llm-costs, products, orders, customers,
inventory, newsletter, deliverables, sessions and contact. All return HTTP 307
with original destinations. Authorized SQL queries/filters/windows and recovery
remain inside local data boundaries; authorization still belongs to each route.
