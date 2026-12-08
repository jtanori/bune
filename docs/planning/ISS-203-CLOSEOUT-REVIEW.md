# ISS-203 Closeout Review — 2026-12-08

**GitHub issue:** [#109 — Admin surface contracts](https://github.com/jtanori/com/issues/109)

**Reviewed implementation:** `d87e1f02031d71f2583afd6f1f3bdef1004caf84` (PRs [#134](https://github.com/jtanori/com/pull/134) and [#138](https://github.com/jtanori/com/pull/138) merged)

**Decision:** **Not ready to close. AC-02 is not met.** The obsolete ISS-202 dependency is satisfied; the remaining blocker is route-level list integration.

This is a closeout review and implementation plan, not a change to the frozen surface contract. See [`ISS-203-STREAM-B-CONTRACT.md`](./ISS-203-STREAM-B-CONTRACT.md) for the contract and its historical Stream B evidence.

## Acceptance review

| AC | Result | Evidence / finding |
|---|---|---|
| AC-01 | **PASS** | One presentation-only admin shell; capability-filtered navigation is supplied by the layout. |
| AC-02 | **FAIL — blocker** | The table and state primitives exist, but the route contract is not integrated across admin lists. Products and orders fetch unbounded result sets and filter in memory; neither supplies pagination. The table's optional footer is only a slot, and its test proves slot rendering, not working pagination. List-specific loading/error integration is also absent on those routes. |
| AC-03 | **PASS** | Collaborator-facing data uses operational DTOs without totals/subtotals; route guards and the merged integration/E2E evidence support the opacity invariant. |
| AC-04 | **PASS** | Density is switched through the global root attribute and token geometry. |
| AC-05 | **PASS** | Fixture, state, region, and slot contract tests pass. |
| AC-06 | **PASS** | The combined palette gate now includes the former Stream A files, as well as admin/account/auth scope. |
| AC-07 | **PASS** | The page-size gate enforces the 250-line ceiling with extraction where needed. |

### AC-02 evidence

- `src/app/[locale]/admin/products/page.tsx` uses `findMany` for the full product set, then applies search/type/archive filters in JavaScript. It passes no pagination footer to `AdminDataTable`.
- `src/app/[locale]/admin/orders/page.tsx` selects the full ordered set, then applies status/search filters in JavaScript. It has no page parameters, database limit/offset, or pagination footer.
- `AdminDataTable` deliberately provides only an optional route-owned footer slot; its unit test renders a sample footer but does not verify paging behavior.
- `AdminStateRegion` can render loading/error states, but these list routes do not wire those states around their data queries. There is no `loading.tsx` or `error.tsx` under the admin route tree. The inherited `src/app/[locale]/error.tsx` supplies generic route recovery, not a list-specific state contract.
- Initial inspection also finds customers capped at 100 without a pager, unbounded users/inventory queries, and jobs tables capped at 50 without navigation. Some may be intentionally bounded previews; an inventory must distinguish those from full browse lists before implementation. Any exception to AC-02 must be explicit and reviewed, not silently assumed.

The Stream B contract currently specifies that routes own fetching, filtering, and pagination (§5.7); the implementation should honor that boundary rather than moving query logic into `AdminDataTable`.

## Resolution plan for AC-02

1. **Inventory the list routes.** Build a route-by-route matrix of table/list consumers, current query/filter behavior, existing limits, loading/error behavior, and intended browsing semantics. Include products, orders, customers, inventory, sessions, users, jobs, newsletter, deliverables, LLM costs, and nested/detail lists. Mark dashboard/recent summaries separately; get approval for any list excluded from full pagination.
2. **Add server-side pagination to full browse lists.** Validate page/page-size query parameters; apply filters in the database before counting and fetching; use a stable deterministic sort; fetch only the requested page; preserve locale and active filters in previous/next links. Reuse a shared, accessible pagination control in the existing route-owned `AdminDataTable.footer` slot. Do not implement client-side paging over an unbounded result set.
3. **Wire list states at the route boundary.** Use a route/loading boundary or a streamed list region for loading, and a list-level error state with safe localized copy and recovery. Reuse `AdminStateRegion` where appropriate. Keep the locale error boundary as a final fallback, not as proof of each list's contract; never show raw database errors.
4. **Preserve current invariants.** Authorization remains before data access; surfaces stay presentation-only; search/status filters and stable ordering continue to work; collaborator views never receive money totals. No schema migration is presumed—document a separate need if query performance requires one.
5. **Prove the behavior.** Add query/integration coverage for filtered counts, page boundaries, stable ordering, and empty results; route/E2E coverage for pagination links preserving filters, plus loading/error recovery and authorization. Test the actual control and query behavior, not just that a footer slot renders.
6. **Re-run closeout verification.** Capture per-route AC-02 evidence, run the issue's integration/E2E/type/lint verification and `npm run verify` (or link equivalent green CI), then update the canonical issue status. Keep overall closeout unchecked until AC-02 passes.

### Non-blocking observation

The reported surface test run emits a React warning for `invalid={false}` reaching the DOM. It is not the AC-02 blocker; track or fix it separately unless the AC-02 implementation touches the source and can address it without scope creep.

## Verification evidence

**Local results recorded in the supplied review:**

- `npx vitest run tests/unit/surfaces` — **88 passed across 3 files**.
- `npm run catalog:check` — **PASS**.

These two local commands were not rerun in this checkout because dependencies are not installed. The merged GitHub Actions runs were independently inspected with `gh run view`:

- [PR #134 run 47943040901](https://github.com/jtanori/com/actions/runs/47943040901) — workflow successful; TypeScript, lint, unit, integration, build, Playwright E2E, evidence hygiene, and themed E2E steps passed.
- [PR #138 run 47959658855](https://github.com/jtanori/com/actions/runs/47959658855) — same required verification workflow successful, including the listed static, unit, integration, build, Playwright E2E, and themed E2E steps.

**Check distinction:** the separate CodeRabbit check on PR #138 is reported as failed after 10 minutes; the required GitHub Actions verification workflow itself is successful. This review does not describe every PR check as green.

## Handoff to the implementation agent

> Implement **ISS-203 AC-02 only**. Begin with the route inventory above and report which lists are full browse lists versus intentionally bounded summaries. Add server-side, filter-preserving pagination for full lists, and route/list-level loading and error states using the existing contracts. Keep data fetching and state decisions in routes; keep surfaces presentation-only. Do not weaken authorization, collaborator revenue opacity, tests, or the frozen admin contract. Add tests for real query/page behavior and loading/error/empty states. Update this review with a per-route evidence matrix; do not mark ISS-203 complete or close #109 until AC-02 and full verification pass. Keep the `invalid={false}` React warning separate unless a safe, directly related fix is trivial.
