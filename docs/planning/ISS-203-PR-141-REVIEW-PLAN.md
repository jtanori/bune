# PR #141 — verified review triage and fix plan

Date: 2026-12-08 UTC. Reviewed head: `9ebce9f84e0d6f2d90db3a08715753c01ed96125`.
Original scope: verify findings and plan corrections. User subsequently authorized
implementation after updating main; see execution status below.
Owner for the six in-scope items: ISS-203 [#109](https://github.com/jtanori/com/issues/109), PR [#141](https://github.com/jtanori/com/pull/141).

## Verification / disposition

| Finding                                                   | Verification result                                                                                                                                                                                                                                                                                                                                                        | Scope / owner                                                                                                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Retry does not request fresh server data                  | **Verified defect.** Production-mode browser: load the failing sessions query, wait until idle, observe requests while clicking Try again. Zero new requests over 1.5 seconds, error remains. Source passes `reset` directly with no refresh. Existing unit test only proves callback invocation; browser test navigates elsewhere rather than proving transient recovery. | Fix here, #109 AC-02 error recovery.                                                                                                                        |
| Missing UI Doc-Touch files                                | **Verified documentation gap.** AGENTS.md ADR-030 explicitly lists the files; current PR changes ADMIN_SPEC and planning docs but omits the mandatory design-system/page/theme/audit/prompt rows.                                                                                                                                                                          | Fix here. Do not defer required documentation to the governance/catalog epics.                                                                              |
| Missing collaborator/booking domain docs                  | **Verified documentation gap.** `getExceptions`, `getAssignedOrdersForCollaborator`, and `getCollaboratorSessions` now accept optional windows and use ID tie-breakers. Their mandatory domain docs and PAGES_SPEC are unchanged.                                                                                                                                          | Fix here, combined with UI documentation work.                                                                                                              |
| Independent pager tests can miss swapped offsets          | **Verified coverage gap, not a demonstrated query bug.** Integration tests pass page=failedPage=1 and then 2, and aggregate labels across both lists; swapped offsets are indistinguishable. Unit test uses different offsets but only checks that both appear, not their query association. Current route code associates the offsets correctly.                          | Strengthen tests here, #109 AC-02.                                                                                                                          |
| Loading test uses hard navigation rather than pager click | **Verified coverage gap, not yet a reproduced client-navigation defect.** The test locks products but calls `page.goto` for page 2. It does not exercise Next Link navigation or prove a non-prefetched request suspends on click.                                                                                                                                         | Strengthen browser evidence here, #109 AC-02.                                                                                                               |
| Customer-detail fallback may change 404 into 200          | **Verified defect; same cause also affects orders and product edit.** See reproduction below. No evidence of data disclosure: capability checks still precede record queries.                                                                                                                                                                                              | Fix all three instances here; direct regression introduced by PR loading boundaries, not unrelated scope expansion.                                         |
| Deep OFFSET can impose expensive query work               | **Verified risk, impact unmeasured.** Parser accepts page 1,000,000, permitting OFFSET 24,999,975 with LIMIT 26. That limits returned rows, not scan/sort/discard work. No representative large-data benchmark or production incident establishes severity.                                                                                                                | Separate performance follow-up [#144](https://github.com/jtanori/com/issues/144). No arbitrary new history cap or cursor/index redesign in this correction. |

Source review: [CodeRabbit review](https://github.com/jtanori/com/pull/141#pullrequestreview-6233284081).
Inline discussions: [retry](https://github.com/jtanori/com/pull/141#discussion_r4835075855),
[UI docs](https://github.com/jtanori/com/pull/141#discussion_r4835075871),
[domain docs](https://github.com/jtanori/com/pull/141#discussion_r4835075882),
[client loading](https://github.com/jtanori/com/pull/141#discussion_r4835075890).

### Runtime reproduction

Used the existing owned disposable PostgreSQL 19 (5543), production Next app
(3000), and Chromium 158 setup from the implementation verification. No schema,
fixture, production/shared database or application-code modification was made.

1. Sign in as the seeded test admin.
2. Navigate to `/en/admin/sessions?when=all&collaborator=not-a-uuid`.
3. Wait for the error region and network idle; attach a browser request listener,
   click Try again, observe for 1.5 seconds: **0 requests, error still visible**.
   This verifies lack of fresh server work, not successful transient recovery.
4. Request missing records using a valid, nonexistent UUID for UUID routes:

| Request                                                        | Actual HTTP status | Rendered h1    |
| -------------------------------------------------------------- | ------------------ | -------------- |
| `/en/admin/customers/00000000-0000-4000-8000-000000000000`     | 200                | Page not found |
| `/en/admin/orders/AC02-NONEXISTENT-REVIEW-PROBE`               | 200                | Page not found |
| `/en/admin/products/00000000-0000-4000-8000-000000000000/edit` | 200                | Page not found |

The base commit had no admin loading files. The current customer detail is also
wrapped in `withListBoundary`, so deleting only its ancestor loading file would
not solve the whole problem. Order/product detail inherit new parent list
loading files even without that wrapper.

`npm run doctor` still reports the known six standard-stack failures (Docker,
.env.local, Compose PostgreSQL and MinIO health); fallback app and email HTTP
respond. No SMTP/MinIO/PG16 parity claim follows from these probes.

### CI is green, but does not disprove these findings

[Current-head run 47968916671](https://github.com/jtanori/com/actions/runs/47968916671)
on `9ebce9f` passed Gates 1–7, 2b and 6b, confirmed with GitHub job-step API;
remaining listed PR checks also pass. CodeRabbit approved while leaving findings.
The missing status/retry/client-navigation assertions explain why these defects
can coexist with green CI. Do not close #109 or mark these threads resolved.

## Ordered implementation plan — next step, not performed here

### 1. Restore HTTP status semantics before streaming detail records

- Keep authorization and initial record lookup/notFound outside any emitting
  Suspense/loading boundary for customers/[id], orders/[orderNumber], and
  products/[id]/edit.
- Remove/relocate inherited list loading boundaries that cover these detail
  routes. Preserve list-page pending behavior through the existing page-local,
  query-keyed boundary. Do not add root admin loading.
- For customer detail, stream only paginated history **after** an authorized,
  existing customer is established; preserve independent history queries.
- Extract a route-adjacent presentation organism if needed to keep pages within
  the existing 250-line ceiling. Queries/state decisions remain in route code;
  no frozen surface-contract widening.
- Add real HTTP/browser regressions asserting 404 **and** not-found UI for all
  three missing routes, plus authorized existing-record rendering and existing
  anonymous/collaborator/owner denial tests. Add them before the fix and show
  they fail on current head.

### 2. Make retry initiate fresh server work

- Add route-client refresh plus boundary reset, coordinated with a transition;
  verify ordering with actual Next 15 behavior, not just CodeRabbit's snippet.
- Preserve generic translated error text, accessible recovery and SQL/PII
  sanitization. Keep existing surface props unchanged.
- Unit-test refresh and reset invocation. Browser-test an additional RSC/server
  request on click, then genuine success after a reversible transient failure
  clears. Choose a test-only fault mechanism in the owned disposable environment
  before implementing; do not add a production fault-injection hook. The
  permanent invalid-UUID fixture alone cannot prove transient recovery.

### 3. Prove client pager loading and independent query association

- Start from an already rendered products list, ensure the next-page request is
  not prefetched/cached, hold the real query with the existing owned-test table
  lock, **click the actual pager link**, and assert loading/busy UI before
  release. Always release the lock in finally and assert URL/filter/row results.
  Explicitly control prefetch (test interception or route-owned Link prefetch
  policy) rather than relying on timing. Do not replace with hard navigation.
- For jobs and deliverables, use different `page` and `failedPage` values in
  each integration case, scope assertions to the corresponding list, and verify
  the unchanged list and both pager URLs. Seed distinguishable failed/nonfailed
  records so wrong predicates or swapped offsets cannot pass accidentally.
- Unit assertions must associate offset 25/75 with the matching SQL predicate
  and table, not just search for both numbers globally. Negative control:
  temporarily swapping page associations must fail the test; restore afterward.

### 4. Complete the documentation matrix without generated-file drift

- Update PAGES_SPEC, DESIGN-SYSTEM_SPEC, THEMING_SPEC, DESIGN-SYSTEM-AUDIT and
  applicable prompts (especially integration/component-building guidance) with
  concise route-owned paging/state boundaries, scope exceptions and the
  pre-stream detail-status rule. Do not edit every prompt mechanically.
- Update booking.md and collaborators.md: optional window defaults (currently
  limit 2,147,483,647 / offset 0 when omitted), route 25+lookahead usage, ordering
  and ID tie-breakers, collaborator scope, complete weekly-editor behavior.
- COMPONENT-CATALOG is generated. Where useful, clarify existing manifest
  documentation for AdminDataTable/AdminStateRegion ownership, then regenerate
  with `npm run catalog:build`; no manual catalog edits, duplicate component or
  invented new surface. Verify `catalog:check` and manifest tests.
- Update review/inventory/status evidence with actual fix results and link #144
  as an unmeasured deferred risk. Do not claim AC-02 passing until the reproduced
  regressions and evidence gaps are addressed.

### 5. Verification and closeout gate

- Focused: `npx vitest run tests/unit/admin-list-pagination.test.tsx tests/unit/surfaces`,
  real-PostgreSQL `npx vitest run tests/integration/admin-list-pagination.test.tsx`,
  rebuilt production browser pagination and missing-detail/status tests.
- Full: `npm run typecheck`, `npm run lint`, `npm run audit:settings`,
  `npx vitest run tests/unit`, `npx vitest run tests/integration`, `npm run build`,
  full Playwright, separate themed build/override, `npm run catalog:check`,
  `npm run theme:check`, `npm run evidence:check`, formatting/diff checks.
- Capture commands/services/results, run standard CI on the new implementation
  SHA, reply to each review discussion with evidence, and only then resolve
  addressed threads. Keep #109 open until closeout review; this plan is not a
  fix, merge authorization, or waiver of any acceptance criterion.

## Out-of-scope routing decision

Created [#144 — Admin pagination: measure and bound deep-offset query work](https://github.com/jtanori/com/issues/144).
Searched open issues and all-state pagination/offset/deep-pagination matches.
Existing #83 owns public CDN/ISR, not private admin pagination cost; #109 owns
functional contracts; no matching independent performance issue existed.
#144 owns benchmarks, query-work budget, keyset/index/policy decision, preserved
history reachability, and evidence. No speculative severity or production
incident claim, and no silent reduction of accessible history in PR #141.

## Execution status — 2026-12-08 UTC

Main merged at `6c67d45`; six scoped fixes implemented. Full local static, unit,
real-DB integration, standard build/browser and separate themed build/browser
checks pass. Negative-control swapped Jobs offsets fails as required and was
restored. See [closeout evidence](./ISS-203-CLOSEOUT-REVIEW.md#follow-up-verification-after-main-merge--2026-12-08-utc)
for counts, route evidence, failures resolved, and sandbox fidelity limits.
New-head CI/review still required; #109 stays open and #144 remains deferred.
