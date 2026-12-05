# ISS-126 — Owner legal workflow, Mexico pack and consent/release gate

Scope: [#53](https://github.com/jtanori/com/issues/53),
[local specification](../docs/planning/issues/ISS-126-owner-legal-dashboard-mx-pack-and-release-gate.md).
Base: `88715db681a7bdf0469c1115915109240e2b4600` (ISS-125 / PR #68).
Working branch: `arena/e20763fc-com`.

**Historical implementation evidence — superseded for PR #72 review corrections.**
The green checks below apply to the original implementation, **not** to the later
request-changes findings. Current revision status, regressions and CI are recorded
in [ISS-126 review verification](ISS-126-REVIEW-VERIFICATION.md). The original
archive recovery, public rendering, bootstrap ordering and fixture-isolation
claims were incomplete; the review revision addresses them without implying that
old green CI proved those cases. PR #72 remains unmerged.

No production database, release variable, secret or release dispatch was changed.
The value of `RELEASE_GATE_ENABLED` was not verified; this record does not assert
that it is unset or grant permission to enable it. No external payment, email or
storage-provider operation is established by these local legal fixtures.

## Full-service CI and security checks

[CI run 47477328649](https://github.com/jtanori/com/actions/runs/47477328649)
completed **successfully** for implementation commit
`ba29eda925c44923ad6e3136128d4afbf54c08e4`. The jobs/steps API confirms every gate,
not just an overall workflow badge:

| Check | Observed result |
|---|---|
| Gate 1 — TypeScript strict | SUCCESS |
| Gate 2 — ESLint | SUCCESS |
| Gate 3 — unit tests / i18n | SUCCESS |
| Gate 4 — real PostgreSQL/MinIO/Mailpit integration | SUCCESS |
| Gate 5 — production build | SUCCESS |
| Gate 6 — canonical Playwright suite | SUCCESS |
| Gate 6b — themed browser | SUCCESS |
| Schema drift | SUCCESS |
| Migration phase | SUCCESS |
| Fresh-database migration rehearsal | SUCCESS |
| GitGuardian Security Checks | SUCCESS |
| Preview deployment and preview-comment check | SUCCESS (not production) |

The Full System Verification job
[145539790195](https://github.com/jtanori/com/actions/runs/47477328649/job/145539790195)
completed in **4m23s**. All seven PR check contexts were green and the PR was
mergeable. [Captured API evidence](ISS-126-CI-EVIDENCE.json) contains the source
SHA, run, jobs/steps and check rollup with reproducible query commands.

The sandbox cannot download raw Actions logs from their redirected host; the
actual job/step conclusions above were read from GitHub's API. Exact test counts
in the following section are **local counts**, not inferred CI counts. Later
documentation-only commits must also retain green PR checks before merge; their
latest check links are recorded on the PR. This evidence does not verify a
production migration, release, provider transaction or merchant legal review.

## 1. Environment, commands and observed results

Sandbox: Node **22.22.3**, npm **10.9.8**, real local PostgreSQL **16.11** on port
5433. No Docker, Mailpit or MinIO. Only development/synthetic data was used.
No dependency/lockfile or `.env.local` change. Temporary PostgreSQL/Chromium
packages, libraries and test configuration stay in ignored `.cache/iss-126/`.

[Durable local command output](ISS-126-LOCAL-EVIDENCE.md) preserves the full final
verification/build/focused/browser output, migration checks, negative controls,
read-only DB projections and the deliberately failing fixture audit. Logs carry
the sandbox clock's timestamps; they are not production release timestamps.

| Command / level | Observed result |
|---|---|
| `bash scripts/setup.sh` / operational baseline | **Blocked**, exit 1: Docker unavailable. |
| `npm run doctor` / operational baseline | **Blocked**, exit 1: seven existing infrastructure/config checks. |
| Baseline `npm run verify` | Typecheck/lint pass; **340 unit** pass; **121 integration pass / 8 fail**. |
| `npm run db:migrate` | **Verified**: expand migration 0008 applied to local PostgreSQL; nine migrations in total. |
| `npm run db:seed:legal` | **Verified**: initially inserted one settings row and 14 base drafts, no publication. |
| Final `npm run verify` | Exit **1**. Typecheck/lint pass; **371 unit / 50 files pass**; **150 integration pass / 8 fail / 39 files**. Build/browser not reached by this command. |
| Focused command below | **Verified**, exit 0: **59 tests / 4 files** (30 unit, 29 real-DB integration). |
| `npm run build` (separate final run) | **Verified**, exit 0. |
| Full local Playwright command below | **Verified**, exit 0: **33 passed / 1 skipped**. Skip is only the theme override without `THEME_PACKS`. |
| Separate themed Playwright command | **Verified**, exit 0: **1 passed**, exercising the previously skipped test. |
| `npx tsx scripts/check-migration-safety.ts` with explicit local direct URL | **Verified**: journal/phase/destructive-op/direct URL/**9 applied** all pass. |
| `npm run db:generate -- --name ci-drift-check` | **Verified**: no schema changes/nothing to migrate; before/after hashes of all Drizzle files identical. |
| `git diff --check` | **Verified**: no whitespace errors. |

Focused execution:

```bash
npx vitest run tests/unit/legal-compliance.test.tsx \
  tests/integration/legal-admin.test.ts \
  tests/integration/checkout-consent.test.ts \
  tests/integration/legal-release.test.ts --reporter verbose
```

The eight unchanged local integration failures are:

| Suite | Failures | Missing dependency |
|---|---:|---|
| `ai-deliverables.test.ts` | 1 | MinIO |
| `deliverables.test.ts` | 1 | MinIO |
| `storage.test.ts` | 1 | MinIO |
| `worker-route.test.ts` | 1 | MinIO-backed deliverable processing |
| `booking-email.test.ts` | 2 | Mailpit |
| `booking-reminders.test.ts` | 1 | Mailpit |
| `email.test.ts` | 1 | Mailpit |

They were not replaced with mocks, disabled or counted as passes. Existing npm
vulnerabilities (17 at installation) were not changed by this issue.

### Browser execution and reproducibility

The canonical commands on the normal Docker/CI stack remain:

```bash
npm run build
npx playwright install --with-deps chromium
npx playwright test
THEME_PACKS=atelier-sample npx playwright test tests/e2e/theme-override.spec.ts
```

Local browser downloads/system libraries required a temporary workaround:
`@sparticuz/chromium@158.0.0` installed under `.cache/iss-126/browser`, executable
`/tmp/chromium`, bundled `al2023.tar.br` libraries extracted to
`.cache/iss-126/browser/runtime/lib`. Chromium reported **158.0.8127.0**. Installed
Playwright's canonical browser manifest expects Chromium 159/revision 1255;
this local run is **not** a substitute for canonical CI execution.

With a separately started `npm run start -- --hostname 0.0.0.0` server:

```bash
LD_LIBRARY_PATH="$PWD/.cache/iss-126/browser/runtime/lib" \
  npx playwright test --config .cache/iss-126/playwright.config.mjs
```

Then stop that server and start
`THEME_PACKS=atelier-sample npm run start -- --hostname 0.0.0.0` before:

```bash
LD_LIBRARY_PATH="$PWD/.cache/iss-126/browser/runtime/lib" \
  THEME_PACKS=atelier-sample npx playwright test \
  --config .cache/iss-126/playwright.config.mjs tests/e2e/theme-override.spec.ts
```

The standalone local config uses one worker, no retries, the existing
`tests/e2e` suite and `http://localhost:3000`. Its complete contents are preserved
in the evidence appendix. No tracked Playwright configuration was weakened.

## 2. Acceptance and security evidence

Every row below is **Verified locally** at the listed levels; merchant legal
review and production operations are not inferred from synthetic tests.

| Criterion | Level and concrete evidence |
|---|---|
| ADM-LEG-AC-01 — owner-only routes/actions/nav | Real session/DB tests in `legal-admin` and `checkout-consent`; browser owner and admin/customer/collaborator matrix. Page guards and every action reject unauthorized actors before legal data/input parsing. Forged actor/role fields do not authorize. |
| AC-02 — identity validation/audit | Real transaction asserts active-pack requirements, incremented revision, true session actor, before/after audit, and no partial audit on rejected writes. Owner browser save is read back from DB. |
| AC-03 — draft/preview/publication/history | Real transaction and browser prove draft save, preview without publication, explicit review, immutable snapshot, read-only history, archive retaining history, and subsequent live draft retaining the last public publication. |
| AC-04 — optimistic concurrency | Two simultaneous identity writes and two simultaneous draft writes on a local disposable schema: exactly one winner for each pair, losers return `conflict`, exactly two corresponding audit entries. Stale publish/save also reject. |
| AC-05 — Mexico enable/disable | Ten bilingual override drafts; Spanish-primary editor selection, required MX fields, disable restores base, re-enable retains edit. Browser shows RFC/PROFECO statutory block outside the footer slot. |
| AC-06 — both checkout entry points | Real web action and API tests reject missing/partial/false/nonboolean acceptance (API 422), store server-resolved locale versions/time, ignore forged versions/time, include physical/booking variants, and preserve replay/legacy semantics. Browser removes native validation and still gets server rejection. |
| AC-07 — CLI mode enforcement | Child-process checker tests: known demo draft exit 0; same DB switched to live exit 1; missing MX/placeholder/unreviewed snapshot block; complete reviewed live fixture exit 0. Unreachable DB/absent settings fail closed. Unit tests also reject unknown/null runtime modes. |
| AC-08 — release audit propagation | Child-process `release-audit.sh` fixture: demo **0/PASSED**, change **only DB mode**, live **1/FAILED** with legal BLOCK. Other ISS-118 checks still execute. Migration-only skip does not skip legal. |
| AC-09 — dashboard/CLI parity | Unit test compares every projected check against `evaluateCompliance()` for both locales; real DB test compares checker output exactly to `readComplianceReport()`, used by both owner pages. |
| AC-10 — exclusions | Diff review: no CFDI/SAT implementation, provider/dependency addition, RLS, multi-tenancy or communications changes. Draft/guide explicitly disclaim counsel/certification. |
| AC-11 — no silent publication | Base/MX seeds remain marked drafts. Missing review, remaining starter/TODO copy, unresolved tokens and invalid identity reject publication. Live consent requires matching immutable reviewed history, not just a published-row flag. |
| AC-12 — documentation | Domain/guide, README, PAGES/ADMIN/THEMING, security/operations, API guide/spec, integrations, architecture/domain map, theme source contracts, prompt, ADR-032 implementation reference, baseline/issue/epic synchronized. |

### Real-session access matrix

| Actor | Owner pages/read | All six legal mutations | Browser navigation |
|---|---|---|---|
| Active owner | Allowed | Allowed with valid schema/revision/review | Legal/compliance links visible |
| Admin | Denied | Denied, including forged `role=owner` | Links hidden; pages 404/redirect |
| Customer | Denied | Denied | Links hidden; pages 404/redirect |
| Collaborator | Denied | Denied | Links hidden; pages 404/redirect |
| Anonymous/forged session | Denied | Denied | Direct page boundary tested in integration |
| Demoted owner | Rejected on next real session resolution | Capability denied | Not separately browser-tested |
| Inactive/expired owner | Session resolves to null | No authorized actor | Not separately browser-tested |

Only Next request/cache/i18n plumbing is stubbed for directly invoking server
actions. Session lookup, users/roles, legal persistence, inventory, cart, orders,
transactional audit and real HTTP response handling are not mocked. The owner
action verifies `revalidateTag("legal")` and actual `updatedBy` attribution.

## 3. Database traces and immutability

Migration 0008 is generated from canonical schema and phase-marked **expand**.
Read-only `information_schema.columns` inspection confirms:

```text
legal_settings.revision   NOT NULL DEFAULT 1
orders.privacy_version    NULL allowed, no default
orders.terms_version      NULL allowed, no default
orders.consent_accepted_at NULL allowed, no default
```

No backfill invents historical acceptance. A read-only query after browser tests:

```sql
select privacy_version, terms_version, consent_accepted_at
from orders
where privacy_version like 'demo:%'
order by created_at desc limit 2;
```

Observed synthetic order projection (sandbox server timestamp, not a production
transaction):

```json
{
  "privacy_version": "demo:base/privacy/en@1",
  "terms_version": "demo:base/terms/en@1",
  "consent_accepted_at": "2026-12-05T04:03:24.997Z"
}
```

Real integration additionally asserts `demo:base/privacy/es-MX@<current version>`
and terms equivalents for the web/API paths, with acceptance time between the
server-side test start/end. Forged request strings are ignored. An idempotent
replay with different versions/time returns the original three values. A legacy
internal checkout leaves all three NULL.

The canonical migrated-table transaction verifies publication then attempts an
UPDATE of `legal_document_versions`; PostgreSQL rejects it with `append-only`.
In this historical run, archive kept the one publication; the revision adds an
immutable archive boundary and audited restore. The original audit sequence was
`legal.draft → legal.publish → legal.draft → legal.archive`, ordered by the
monotonic document version, with hashes and without titles/bodies. Transaction
rollback cleans the fixture without disabling triggers. Existing ISS-125
UPDATE/DELETE/TRUNCATE guards remain covered by the full integration suite.

Historical browser fixtures retained immutable history and restored mutable
content; that approach was rejected in review and is no longer used. The revision
uses a disposable migrated database plus isolated app/cache and verifies shared
legal data/history/audit unchanged. The historical read-only projection below is
retained as evidence of the problem, not an endorsed cleanup procedure:
MX/en privacy at draft v15,
three publications, latest published v13. Retained audit rows had hashes and no
`title`, `body` or `sections` payload keys. These accumulated test versions are
not production content. CLI/concurrency schemas copy columns/indexes but not
triggers: their success is not the immutability proof; the canonical-table test
above is.

## 4. Gate evidence, ordering and negative controls

`legal-release.test.ts` executes the real direct-URL read-only checker as a child
process against a uniquely named, guarded local schema. It verifies its report
file, exit codes and exact dashboard parity. The synthetic audit uses a valid
environment *contract*, not real provider credentials or production hosts;
`RELEASE_AUDIT_SKIP_VERIFY=1` and `RELEASE_AUDIT_SKIP_DB_CHECK=1` isolate the audit
checks. Neither flag bypasses legal data. These skipped stages are not passes.

The negative audit contains:

```text
## Legal compliance
| en/legal-settings | block | pass | Mode read from settings |
| en/legal-mode | block | pass | Known compliance mode |
| en/legal-identity | block | fail | Missing/invalid/placeholder fields: legalName, addressLine1, contactEmail |
...
**FAILED** — one or more BLOCK-severity checks failed.
```

The test first asserts **PASSED/exit 0** in demo, then **FAILED/exit 1** after only
`compliance_mode` changes. Its failing final report is intentional and is
preserved in the appendix, not presented as a failed production release.

Release integration was reviewed in the real workflow: preflight checks actual
legal state before backup/migration, then an independent legal gate runs after
expand migration/insert-only seed and applied-count check, before deploy. The
second report is included in the release artifact directory. Real-PG evidence
also removes the additive revision column **only in the disposable schema** and
proves the legal reader works with schema 0007 before migration 0008. An entirely
uninitialized legal DB blocked the original preflight. The former recommendation
for out-of-band backed-up provisioning was incorrect and is withdrawn. The review
revision instead proves the actual 0006 prefix, permits only a narrow pre-backup
deferral with 0007 pending, and retains the strict post-migration gate. See the
current operator guide and review evidence. **The production sequence itself
has not been executed for ISS-126.**

Negative/regression controls actually executed:

1. Temporarily removed `publishedSnapshot` from the publication predicate and ran
   `npx vitest run tests/unit/legal-compliance.test.tsx -t 'fails closed for live snapshot'`.
   It exited **1**: expected the unavailable error, but no error was thrown.
   Restored the guard; all 26 then-existing legal unit cases passed. No mutation
   probe remains in the implementation.
2. Added unknown-mode/null-setting tests before hardening. Running
   `npx vitest run tests/unit/legal-compliance.test.tsx -t 'runtime mode|null mode'`
   produced **4 failures**. Changed readiness to permit warn-only behavior only
   for literal demo, added the known-mode check, and stopped coercing a present
   null mode into demo. All **30** legal unit cases then passed; final full unit
   and browser suites also pass as recorded above.
3. An earlier owner browser run failed on the summary/body label association.
   Added explicit label/input associations, rebuilt, then passed owner **4/4**
   and the complete final browser run. A transient unordered audit assertion was
   also fixed by sorting the SQL result by its actual document version; no
   expected audit event was removed or relaxed.
4. Review found that MX-enabled readiness links incorrectly assumed every key
   had an MX override. The editor now resolves the pack per key through the
   registry; the final owner browser case follows the shipping/accessibility
   links and verifies that each opens the corresponding base document.

## 5. Remaining boundaries

- Full-service/canonical-browser CI and GitGuardian passed for the implementation
  commit above and must stay green for the PR head. Local environment failures
  remain recorded, not hidden. This issue stays **Verification** pending review.
- No merge, release switch, production migration, deployment, legal approval or
  issue closure is authorized by this record.
- Merchant identity, Spanish/English policy review and the current law/practices
  must be checked by the owner and qualified counsel. Templates are drafts, not
  certification, and demo acceptance is not live consent.
- Contact/newsletter consent and production communications remain **#54 / ISS-127**.
- Checkout changes are an intentional pre-launch API contract addition; both
  required booleans, 422/503 behavior and server-authoritative versions are in
  OpenAPI, the agent spec and the headless/operator guides.
