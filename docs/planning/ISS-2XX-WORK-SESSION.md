# ISS-2XX Work Session Tracker — disposable

> Temporary coordination scratchpad for this follow-up session. It does **not** replace GitHub issue bodies or the acceptance criteria in `docs/planning/issues/`. Remove this file when the session is handed back and its results are recorded in the canonical issue records.

**Snapshot:** 2026-12-08

**Base revision:** `d87e1f02031d71f2583afd6f1f3bdef1004caf84`

**GitHub state checked:** ISS-200/201/202 closed; ISS-203/204/205/206/207/208/210/213 open.

## Dependency decision

ISS-203's implementation is merged in PRs [#134](https://github.com/jtanori/com/pull/134) and [#138](https://github.com/jtanori/com/pull/138). The 2026-12-08 acceptance review is complete: AC-02 remains a blocker; AC-01 and AC-03–AC-07 pass. This does **not** block the independent documentation/catalog/security work in the first wave. See [`ISS-203-CLOSEOUT-REVIEW.md`](./ISS-203-CLOSEOUT-REVIEW.md).

ISS-204 consumes the surface patterns from ISS-203, which are present in the base. Review those contracts before making changes that depend on them. ISS-205 should coordinate its token migration with ISS-204. Full ISS-207 completion follows the ISS-204/205/206 artifacts. ISS-208 must be paired with F-C03: same PR or explicitly ordered.

## First wave — start in parallel

### [x] ISS-203 acceptance review — [#109](https://github.com/jtanori/com/issues/109)

**Result:** Review complete; **not ready to close**. AC-02 fails on route-level pagination/loading/error integration. See [`ISS-203-CLOSEOUT-REVIEW.md`](./ISS-203-CLOSEOUT-REVIEW.md) for the AC matrix, evidence, and implementation handoff.

- Surface suite: 88 passed across 3 files; `npm run catalog:check`: PASS (reported local results).
- Merged CI workflows #134 and #138 passed the required static, unit, integration, build, E2E, and themed E2E gates.
- The other first-wave lanes may proceed; keep GitHub #109 open until AC-02 evidence is complete.

### [ ] ISS-206 prompts and theming documentation — [#112](https://github.com/jtanori/com/issues/112)

- Update the six prompts and the theming documentation to match the shipped tokens/components and the current screen/slot state.
- Do not claim all ten screens or all slots are complete while ISS-204 remains open.
- Run the consistency checks in the issue spec and record a dry-run review.
- Own prompt and theming-spec changes; coordinate shared README/AGENTS edits with ISS-210.

### [ ] ISS-210 catalog and contributor workflow — [#115](https://github.com/jtanori/com/issues/115)

- Audit the manifest, generator, generated catalog, contributor guide, and issue/PR template coverage against the current code.
- Keep the built/planned distinction accurate as later surfaces are added; do not list planned components as shipped.
- Complete the small-task onboarding dry run and record the component/layer selected and any manifest step.
- Verify with `npm run catalog:check` and `npx vitest run tests/unit/component-catalog.test.ts`.
- Own catalog/guide changes; coordinate README/AGENTS/template overlap with ISS-206.

### [ ] ISS-213 session revocation and rejection signal — [#125](https://github.com/jtanori/com/issues/125)

- Add `revokeUserSessions` and `revokeAllSessions`, returning deleted-session counts.
- Gate both operations on `users:manage` and write audit rows containing actor and count.
- Distinguish missing cookies from unknown and revoked/rotated tokens; throttle `security.session_rejected` to at most one row per hour per reason. Missing cookies produce no row.
- Add the minimal admin surface using the existing surface contracts; do not expand the `AdminShell` contract without a specific need.
- Use `sessionLookupKey` for every session-token predicate. Account for concurrent rejection checks in the throttle. No schema migration, no secret-setting UI, and no weakening of auth boundaries.
- Add unit and integration coverage, including denied permissions and the no-cookie/throttle cases.

## Next wave — sequence and coordinate

### [ ] ISS-203 AC-02 remediation — [#109](https://github.com/jtanori/com/issues/109)

This is now the active closeout blocker. Use the implementation-agent handoff in [`ISS-203-CLOSEOUT-REVIEW.md`](./ISS-203-CLOSEOUT-REVIEW.md). Keep #109 open until the route inventory, pagination, loading/error states, and per-route evidence are complete.

### [ ] ISS-204 storefront templates/default screens/slots — [#110](https://github.com/jtanori/com/issues/110)

The ISS-203 surface patterns are merged, but its review exposed an AC-02 route-integration gap. Before duplicating list controls, coordinate with the AC-02 implementation agent on the shared pagination/state pattern. Then implement the ten contracted default screens, resolve `PromoBar`/`CartDrawer` slot usage, split the PDP client, and cover states/slots with tests. Preserve legal, consent, checkout, and collaborator-revenue invariants.

### [ ] ISS-205 token adoption and density — [#111](https://github.com/jtanori/com/issues/111)

Run alongside ISS-204 with explicit file ownership. Consume the ISS-200 token families across existing surfaces, reduce arbitrary values where appearance is preserved, and apply compact density without markup branching. Keep reduced-motion behavior and visual evidence.

### [ ] ISS-207 governance gates — [#113](https://github.com/jtanori/com/issues/113)

Complete the design-system audit gates and wire them into `verify`/CI. Existing `catalog:check`/`theme:check` wiring may be prepared earlier, but do not claim the full issue complete until dependent artifacts and warn-to-error evidence are in place.

### [ ] ISS-208 config boundary split — [#114](https://github.com/jtanori/com/issues/114)

Pair with the F-C03 free-shipping fix. Keep `store.config.ts` work in the same PR or explicitly ordered with that fix; establish the single server-resolved policy source and prove cart/checkout agreement. Do not change the threshold independently of the F-C03 decision.

## Parallel-work boundaries

- ISS-203 is a review lane; only make focused fixes if its acceptance review finds a real gap.
- ISS-206 owns prompt/theming-document work; ISS-210 owns manifest/catalog/contributor-guide work. Coordinate overlapping README, AGENTS, and template edits before changing them.
- ISS-213 should consume the already-merged admin surface API and avoid changing shared surface contracts unless necessary.
- Keep ISS-204's storefront implementation separate from ISS-205's existing-consumer migration; agree on ownership for any shared file before editing.
- Run `bash scripts/verify.sh` serially if multiple workers are active; Docker ports and the Playwright server are shared.
- Do not mark any issue Done or close it from this scratchpad without evidence for its acceptance criteria.

## Session handback

For every lane, record changed files, verification commands and results, unresolved blockers, and the canonical issue/spec updates needed. Once those records are made and this session is handed back, delete this disposable tracker.
