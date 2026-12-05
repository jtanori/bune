# ISS-126 / PR #72 — request-changes revision evidence

Branch: `arena/e20763fc-com` · [PR #72](https://github.com/jtanori/com/pull/72) ·
[#53](https://github.com/jtanori/com/issues/53). Review baseline: `0d220f8`.

**Verified:** technical review corrections, local regression/browser evidence
and fresh full-service CI for `2467bdb21a8f1c487e2ed07c460a9137f430ba95`.
[Run 47484519834](https://github.com/jtanori/com/actions/runs/47484519834) passed
Gates 1–6/6b and migration checks; all seven PR check contexts, including
GitGuardian, passed. [Captured API evidence](ISS-126-REVIEW-CI-EVIDENCE.json)
records the exact source SHA and job/step conclusions. Prior-head checks were
not reused as proof. The owner subsequently accepted the technical re-review at
`2896416` and authorized merge after the guard is documented and final checks
pass; see the sequencing record below. #53 remains in Verification rather than
implying that a production guard or merchant legal review was delivered.

**Failed locally:** universal `npm run verify` exits 1 on the same eight missing
Mailpit/MinIO tests as baseline. Typecheck/lint and all 380 unit tests pass; 157
integration tests pass. **Blocked locally:** those services. **Deferred:** the
separate owner/product/legal decision on production demo acceptance, now tracked
in ISS-131; it is not a blocker to the explicitly authorized PR #72 merge.
Production operation and merchant legal approval are not established by fixtures.

No production database, secrets, release settings or release dispatch were
changed during the technical review or guard-planning revision. Issue closure
remains owner-side; subsequent merge authorization is recorded below.
`RELEASE_GATE_ENABLED` remains unverified/unmodified; its required setup/approval
conditions still apply. `LEGAL_ROUTES_ENABLED` lookup returned HTTP 403 (not proof
of false); smoke no longer depends on that variable.

## Owner re-review and merge/guard sequencing

[Posted re-review](https://github.com/jtanori/com/pull/72#issuecomment-7433424114)
accepted the technical corrections at `2896416`, with all seven required checks
passing in [run 47484959000](https://github.com/jtanori/com/actions/runs/47484959000).
The owner's subsequent instruction was to merge, log the guard in full, and
return to its design in a follow-up session. The documentation head must retain
green required checks before the explicitly authorized merge.

[ISS-131](../docs/planning/issues/ISS-131-production-legal-mode-guard-and-bootstrap.md)
is the detailed **Backlog, not implemented** follow-up. Current known-demo
checkout/release behavior remains unchanged. This is merge/sequencing acceptance,
not production rollout or legal certification; the separate real-sales policy
and safe initial owner-bootstrap design still require discussion. The PR is the
source of truth for the eventual merge SHA and final-head checks. No extra
runtime changes are part of the guard-planning commit.

## 1. Review disposition and concrete proof

| Review finding | Correction | Evidence |
|---|---|---|
| 1 — pre-0007 bootstrap blocks before backup | Preflight alone defers an entirely absent legal schema only after a direct read verifies the applied journal count, each timestamp/hash and committed prefix, with 0007 expand pending. All other legal checks remain strict; no out-of-band manual provisioning path. | `legal-bootstrap.test.ts` applies the actual 0000–0006 SQL/journal to a test-owned DB, runs complete preflight, then applies actual 0007/0008. It asserts preflight made no schema/data writes. Workflow-order unit check retains backup before expand/seed and the mandatory legal gate before deploy. |
| 1 — fail-closed negative cases / post-migration authority | No exception in standalone checker/audit/post-migration gate. | Real outage, partial schema, missing/mismatched journal/count, missing settings after migration, broken already-migrated schema (including missing history with zero documents) and live drafts BLOCK. Seeded known demo WARN/exit 0; the same live drafts BLOCK/exit 1; reviewed live fixture PASS. CLI is a real child process. |
| 2 — archive cannot recover | Owner **Restore to draft** action, server RBAC, CAS, incremented version, cleared review, transactional `legal.restore` audit. Existing history status records immutable withdrawal boundaries; restoring never revives a withdrawn publication. | Real-session action matrix includes restore; canonical migrated-table test covers restore/stale rejection/republish, immutable boundary and a pre-revision archive. Concurrent restores produce exactly one winner and one audit. Browser withdraws/restores and requires new reviewed publication. |
| 3 — public published row lacks immutable proof | Live selection verifies content/version/reviewer/date. Mismatch selects a valid immutable snapshot or marked draft, warns outside overrides, and still blocks readiness/new checkout. | Unit tamper matrix (copy/reviewer/date/missing proof), SSR warning assertion, real-PG direct-row tamper. Existing rendering fixtures now include genuine matching reviewed snapshots rather than trusting a status flag. |
| 4 — settled replay rejected by later legal unreadiness | Acceptance remains first; order-input validation is preserved. Existing settled/pending orders reuse original consent; only new orders resolve current readiness/versions. | Both actual web action and API return `already_settled` after legal switches to live-unready; stored consent remains identical. Missing acceptance still fails, invalid replay input rejects, cancelled retry/changed cart requiring a new order get `legal_unavailable`/503 and no new row. |
| 5 — MX statutory block disappears during outage | Unknown settings are not treated as MX disabled. Layout retains a conspicuous unavailable-identity region with pending fields, including cold starts, without inventing identity or adding a second env authority. | Real refused-connection reader/SSR test plus isolated cold-start browser app whose MX-configured settings table is unavailable; both locales retain visible statutory/pending disclosure. Known base without MX still omits the MX block normally. |
| 6 — optional legal smoke | All six public routes in both locales are unconditional; workflow no longer passes `LEGAL_ROUTES_ENABLED`. | Unit asserts all 12 paths and absence of flag dependency. Full browser covers six routes × both locales. Production smoke itself was not dispatched. |
| 7 — standalone report directory missing | `finishChecker` creates parent directories before append. | Real CLI invoked with a nonexistent nested report directory; demo/live exit codes and appended report contents asserted. |
| 8 — shared E2E legal mutations/history accumulation | Dedicated local DB with actual migrations/triggers, separate app process and `.next` cache. Shared settings/documents/history/audit are asserted unchanged; teardown drops only generated fixture DB. | Owner and keyboard-consent journeys repeated twice: 10/10 pass. Full browser also passes. Read-only cleanup query: zero remaining review fixture databases; historical shared history intentionally retained. No trigger disabling or shared version-increment “restoration.” |
| 9 — links inside checkbox labels | Separate `label`/`htmlFor`, link IDs and `aria-describedby`; translated “Read…” link labels. | SSR structure assertions; browser keyboard opens each link in a new tab without toggling either checkbox, then toggles the checkbox via Space; native validation bypass still fails server acceptance. |
| 10 — per-request outage warning flood | One generic warning per continuous outage in each server process, reset only after a complete successful bundle read. No URL/SQL/content logging. | Three real refused reads produce one warning; successful read followed by another outage produces the second, not one per request. |
| 11 — production demo-consent policy | **Decision remains open**, not silently changed. Known-demo remains WARN/exit 0 and `demo:` acceptance, including production runtime. | Guide/ADR/operations explicitly distinguish current behavior from permission for commercial go-live. No automatic production-only prohibition or approval is claimed. |

The documented production starting point (`0000–0006`, 7/7) is documentary context,
**not** a production DB query made here. An authorized release operator must confirm
actual state. No cloud backup, production migration, deployment or production smoke
was executed by the bootstrap fixture. The fixture proves preflight/migration/gate
logic against actual SQL; workflow ordering is separately asserted.

The outage correction is deliberately fail-visible: when the authoritative settings
cannot be read, it does **not** claim that stale/brand identity is current or that MX
is disabled. It shows pending disclosure on unknown jurisdiction. Live new checkout
already fails closed; server-local log coalescing is not a fleet-wide alert system.

## 2. Commands and observed local results

Environment remains Node 22.22.3 / npm 10.9.8, real local PostgreSQL 16.11 on 5433.
Docker, MinIO and Mailpit are unavailable. No dependency/lockfile or `.env.local`
change; `.env.example`/doctor updates are guidance only. No RTK executable was
available, so captured output is unfiltered. Original output/hashes are preserved
in [review local evidence](ISS-126-REVIEW-LOCAL-EVIDENCE.md).

| Execution | Result |
|---|---|
| Refreshed setup / doctor baseline | Both exit 1; Docker missing; doctor has six infrastructure/configuration failures, host PG reachable. |
| Refreshed baseline `npm run verify` | Typecheck/lint pass; 371 unit pass; 150 integration pass / eight infrastructure failures. |
| Final `npm run verify` | Exit 1; typecheck/lint pass; **380 unit / 51 files pass**; **157 integration pass / 8 fail**, 7 failed / 33 passed files. Build/browser not reached by this command. |
| Final focused domain suite | Exit 0; **102 tests / 9 files pass**. |
| Separate production build | Exit 0. |
| Repeated owner + consent browser journeys | Exit 0; **10 pass**, two repetitions, no retries. Shared legal-state assertion runs at fixture teardown. |
| Cold-start outage browser | Exit 0; **1 pass**. |
| Full browser suite | Exit 0; **34 pass / 1 expected theme skip** (35 total). |
| Separate themed browser | Exit 0; **1 pass** (the otherwise skipped test). |
| Migration safety | Exit 0; nine committed/journaled/applied migrations pass. |
| Drift generation | Exit 0; no schema changes; all Drizzle files byte-identical before/after. No new migration for recovery boundaries. |
| Fixture cleanup read | Zero `iss126_test_*` databases remain; shared historical legal history not deleted. |

Unchanged local failures: `ai-deliverables`, `deliverables`, `storage`,
`worker-route` (MinIO); `booking-email` (two), `booking-reminders`, `email`
(Mailpit). None was mocked away, disabled or counted as a pass. The generated
tracked release report was captured and restored, not replaced with a passing
report. The intentional live BLOCK in `reports/release-audit.md` is fixture
negative-path evidence, not a production release failure.

Focused command:

```bash
npx vitest run \
  tests/unit/legal-review.test.tsx tests/unit/legal-compliance.test.tsx \
  tests/unit/compliance-registry.test.ts tests/unit/compliance-rendering.test.tsx \
  tests/integration/legal-bootstrap.test.ts tests/integration/legal-admin.test.ts \
  tests/integration/legal-documents.test.ts tests/integration/checkout-consent.test.ts \
  tests/integration/legal-release.test.ts
```

Canonical browser commands remain unchanged (`npm run build`,
`npx playwright test`, separate `THEME_PACKS=atelier-sample` theme run). The owner
and outage specs now start their **own** local migrated DB/app/cache; PostgreSQL
`CREATEDB` is needed, never a remote/production URL. Generated database names and
cleanup are guarded; production runtime is refused by the test fixture.

Local browser execution used the same temporary Chromium 158/runtime/config as
the historical record, not a weakening of tracked Playwright configuration:

```bash
# Normal Next server separately started on 0.0.0.0:3000.
LD_LIBRARY_PATH="$PWD/.cache/iss-126/browser/runtime/lib" \
  npx playwright test --config .cache/iss-126/playwright.config.mjs
# Separate repeatability run:
LD_LIBRARY_PATH="$PWD/.cache/iss-126/browser/runtime/lib" \
  npx playwright test --config .cache/iss-126/playwright.config.mjs \
  tests/e2e/legal-owner.spec.ts tests/e2e/checkout-consent.spec.ts --repeat-each=2
# Stop normal server; start THEME_PACKS=atelier-sample server, then:
LD_LIBRARY_PATH="$PWD/.cache/iss-126/browser/runtime/lib" THEME_PACKS=atelier-sample \
  npx playwright test --config .cache/iss-126/playwright.config.mjs \
  tests/e2e/theme-override.spec.ts
```

Both preview servers were stopped afterward. Canonical CI browser/service results
must be recorded separately; local counts are not inferred CI counts.

## 3. Regression controls actually executed

Each temporary mutation was restored in a `finally` block; no probe remains in
source. Full outputs, command/exit metadata and the restored 102-pass run are
captured in the appendix.

| Deliberate regression | Observed failure |
|---|---|
| Replace preflight helper with unconditional strict checker | Real 0006 fixture fails preflight: absent legal tables block before backup (exit 1). |
| Set publication mismatch guard false | Four failures: missing proof/changed copy/reviewer/date expose or trust the wrong published row (exit 1). |
| Ignore immutable archive boundary | Restored draft wrongly serves withdrawn publication; expected fallback, got database (exit 1). |
| Resolve legal consent before replay lookup again | Paid replay throws `Reviewed legal documents are unavailable` instead of `already_settled` (exit 1). |

During initial verification, two older unit fixtures also exposed assumptions:
a snapshot object carried an extraneous draft review field, and a rendering test
manually set `status=published` without immutable proof. The former was corrected
by comparing only document-row review metadata (selected snapshots are already
verified); the latter now constructs matching reviewed history. No protection
was relaxed to preserve the obsolete fixture. Failed logs are retained.

A further real-PG negative case was written before hardening: a known-demo
settings row with zero documents and a missing history table incorrectly passed
because the reader skipped the history query. It failed the new regression
(exit 1). The reader now queries/validates history even with zero documents;
preflight also rejects an unexpected existing legal schema when its plan says
0007 is pending. The restored focused/universal suites cover both cases.

## 4. CI and remaining boundaries

Review-fix source commit: `2467bdb21a8f1c487e2ed07c460a9137f430ba95`.
Fresh workflow [47484519834](https://github.com/jtanori/com/actions/runs/47484519834)
completed **SUCCESS**. Full-system job
[145562957703](https://github.com/jtanori/com/actions/runs/47484519834/job/145562957703)
took **3m38s**. API evidence confirms each gate, not just the workflow badge:

| Check | Actual result |
|---|---|
| Gate 1 — strict TypeScript | SUCCESS |
| Gate 2 — lint | SUCCESS |
| Gate 3 — unit/i18n | SUCCESS |
| Gate 4 — live PostgreSQL/MinIO/Mailpit integration | SUCCESS |
| Gate 5 — production build | SUCCESS |
| Gate 6 — canonical Playwright | SUCCESS |
| Gate 6b — themed E2E | SUCCESS |
| Schema drift, migration phase, migration rehearsal | All SUCCESS |
| GitGuardian | SUCCESS |
| Preview deployment and preview-comment checks | SUCCESS (not production) |

The PR was OPEN/MERGEABLE with all seven check contexts green. Durable API
run/jobs/steps/rollup data and query commands are in
[review CI evidence](ISS-126-REVIEW-CI-EVIDENCE.json). This evidence-only follow-up
commit must also retain green checks; its latest-head links are recorded on the
PR. Historical runs 47477328649 / 47477850848 are not used as review-fix proof.
Raw Actions logs were not downloaded (prior redirected-host fetch failed);
counts in this report are local, not invented CI counts. No production release
or external provider transaction is established by these check conclusions.

- Owner/product/legal must decide whether a production deployment may accept
  unreviewed demo orders. Initial seeded demo state and a WARN gate do not grant
  that approval. Commercial go-live needs actual merchant identity, both locales'
  review and live mode; any stronger production policy requires approval.
- Production DB state, secrets, environment readiness and release flags are not
  verified or modified here. Keep `RELEASE_GATE_ENABLED` enablement gated on the
  established setup/checklist and owner authorization.
- Merge is now explicitly authorized after the planning documentation and final
  checks; no issue closure or production rollout is implied. **#54 / ISS-127
  remains subsequent scope**.
