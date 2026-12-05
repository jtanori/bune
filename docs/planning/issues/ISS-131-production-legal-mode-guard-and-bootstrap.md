# ISS-131: Production legal-mode guard and safe first-release bootstrap

- **Issue**: ISS-131
- **Status**: Backlog — policy/design discussion deferred to a follow-up session; not implemented
- **Epic**: [EPIC-012](../epics/EPIC-012-legal-compliance-and-communications.md)
- **Priority**: P1 — production launch safety; not a blocker to the explicitly authorized PR #72 merge
- **Subsystems**: compliance readiness/consent, checkout, owner bootstrap, release/maintenance workflows, deployment configuration/docs
- **GitHub**: tracked by this repository spec and [PR #72](https://github.com/jtanori/com/pull/72); no separate GitHub issue has been created
- **Depends on**: ISS-126 delivery; ISS-118/ISS-128 release contracts; coordination with ISS-129 / PR #73; owner/product/legal decisions below
- **Blocks**: relying on a production-only live-mode guard for real sales (no such guard exists yet)
- **References**: ADR-021, ADR-029, ADR-030, ADR-032; [legal operator guide](../../guides/LEGAL-COMPLIANCE.md)

## 1. Decision recorded at PR #72 re-review

The [re-review at `2896416`](https://github.com/jtanori/com/pull/72#issuecomment-7433424114)
verified the technical corrections and all seven required checks (run
[47484959000](https://github.com/jtanori/com/actions/runs/47484959000)). It identified
production demo consent as the remaining policy decision, not a new technical
regression in the agreed ISS-126 demo contract.

When asked to choose a production guard, explicitly approve production demo, or
hold the PR, the owner gave this instruction:

> Let's merge, log the guard with full details and we will discuss it in a follow up session.

**Recorded decision:** merge the verified ISS-126 implementation with current
known-demo semantics unchanged; defer guard policy/design/implementation to this
follow-up. The documentation commit must pass the required checks before merging.
This is explicit merge/sequencing authorization, **not** a claim that a guard has
been implemented, merchant policies have been reviewed, or unreviewed consent is
legally sufficient for commercial sales. It does not authorize a production
release, deployment, database/secret change, or release-variable enablement.

The strict production policy and its bootstrap mechanism are still undecided.
Do not silently turn this record into either permanent approval of demo sales or
an accepted implementation design. Confirm the decisions in section 4 first.

## 2. Current behavior and concrete risk

1. Expand migrations 0007/0008 create the legal schema and nullable legacy order
   consent columns. `seedLegalDefaults` inserts missing settings with
   `complianceMode = "demo"` and draft documents; it does not publish/review copy
   or create owner accounts.
2. `evaluateCompliance` assigns WARN severity to document/identity failures in
   **explicitly known demo**. `canRelease` is therefore true despite unreviewed
   drafts, and `check-legal-compliance.ts` exits 0. Missing settings, unavailable
   DB/schema and unknown/null modes still BLOCK; this is not a universal bypass.
3. `resolveCheckoutConsent` accepts that known-demo bundle, derives versions and
   server time, and prefixes recorded versions with `demo:`. A production runtime
   currently does not add a live-mode requirement. New orders can therefore be
   accepted against unreviewed drafts after an ordinary seeded deployment.
4. Both public transports still require literal terms/privacy acceptance. Live
   mode requires current reviewed immutable publications. Existing orders retain
   original demo/live/NULL historical consent; changing mode never upgrades it.
5. Preflight defers missing legal tables only for a proved applied journal prefix
   with 0007 expand pending. The strict post-migration checker runs before deploy,
   but **strict today still permits known demo**. A passing demo gate is not
   proof of legal review or launch authorization.

Relevant implementation:

- `src/modules/compliance/{seed,readiness,consent,repository,report}.ts`
- `src/modules/checkout/service.ts` and `src/modules/orders/service.ts`
- `src/app/actions/commerce.ts`, `src/app/api/v1/checkout/route.ts`
- `scripts/{check-legal-compliance.ts,release-audit.sh}`
- `scripts/deploy/{legal-preflight,preflight,smoke,maintenance-check}.ts`
- `.github/workflows/{release,contract-migration,rollback}.yml`
- `src/config/maintenance.ts`, `src/middleware.ts`, owner setup/legal routes

## 3. Proposed direction — not yet approved or implemented

### Scope and exclusions

Proposed scope: the production-context and legal-mode decision, shared new-order
and normal-promotion enforcement, a narrowly restricted first-owner bootstrap if
approved, parity of operator/customer diagnostics, and regression evidence/docs.
Split independent implementation work into linked issues if the approved design
cannot be reviewed and verified as one change; retain these acceptance IDs.

Out of scope: implementing any guard in PR #72; production deploy/variable/secret
changes without separate authorization; automatic publication of starter copy;
retroactive consent edits; a legal opinion or certification; #54/ISS-127 email,
newsletter or contact work; CFDI/SAT, multitenancy, new jurisdiction packs, CMS/RLS,
and unrelated release redesign. Empty-DB support is a decision item, not an
implicit expansion of the current missing-journal exception.

### Expected behavior if the proposed strict policy is approved

Require **live mode plus actual reviewed readiness** for new production orders
and normal production promotion. Keep intentional local/CI/demo-preview behavior
without mistaking a production build for a production deployment. Use one shared,
pure, explicit policy contract for dashboard, checkout and direct-DB checker;
callers derive trusted execution context on the server, never from customer input.

### Production context

Choose and document the authoritative production signal for both runtime and CLI.
`NODE_ENV=production` alone is insufficient: Next production builds/start are also
used locally and in CI. Hosting deployment context and an explicit release-target
contract are candidate inputs, **not new approved configuration in this issue**.
Consider self-hosted copies and missing/conflicting context. A production release
must not silently become a demo preview because an env value is absent.

Any new env/CLI contract must be validated, tested and reflected in ISS-129's
manifest, doctor/setup checks and deployment documentation. Do not use request
headers, query parameters, hidden fields or client roles as an enforcement switch.

### Checkout / consent lifecycle

- Keep literal acceptance validation first (missing/false acceptance remains
  `422 consent_required`) and preserve all other order-input validation.
- For a **new** production order, demo or unready/unknown legal state must reject
  before order insertion, stock/booking reservation or provider effects. Prefer
  the existing `legal_unavailable`/503 contract unless a different API contract
  is explicitly approved and documented.
- Existing paid/settled and pending replays retain their original consent and
  existing replay/session behavior. Do not retroactively rewrite, relabel or
  re-resolve `demo:`/live/legacy NULL evidence. A cancelled order retains its old
  evidence, but a retry that creates a new order must pass today's policy.
- Apply the same rule to web/API and physical/booking checkout; themes must not
  bypass it. Reject client-supplied consent versions/time/production context.

### Release and first-owner bootstrap: solve together

A naive production BLOCK on demo would recreate a deployment deadlock:

`0006 preflight deferral → backup → 0007/0008 → draft/demo seed → production BLOCK → no new owner legal editor deployed`.

Do **not** solve that by skipping backup, migrating/provisioning outside the
workflow, silently publishing starter drafts, switching mode on behalf of the
owner, or adding a general-purpose legal-gate bypass.

Discuss an explicitly approved, restricted **owner/admin-only bootstrap** stage,
separate from normal storefront promotion, or another evidenced owner-review
path. If a restricted stage is chosen, its contract must:

- Keep storefront purchasing and both checkout transports closed, including direct
  server-action/API attempts; do not rely only on hiding the checkout page.
- Preserve the protected environment, exact SHA/CI assertion, backup-before-expand,
  migration locks/journal validation, insert-only seeding and release evidence.
- Permit only the necessary authenticated owner setup/editor/health routes and
  retain session RBAC, token lifecycle, last-owner protection and audited writes.
  Current maintenance allows admin/login/owner-setup, but **not registration or
  all API auth paths**. Prove a real first-account/login/claim journey; do not
  assume that allowing `/owner-setup` alone solves an empty-store installation.
- Make the restricted state observable in reports and verify the actual runtime
  is closed, rather than trusting a workflow flag or a planned env value.
- Define a restricted-stage smoke contract: ordinary smoke expects public/legal
  HTTP 200, which maintenance intentionally replaces with 503. Assert purchasing
  is closed and owner access works during bootstrap, then require the ordinary
  12-path legal smoke when live storefront promotion is approved. Do not use a
  general smoke skip or resurrect `LEGAL_ROUTES_ENABLED` as an escape hatch.
- Require owner-configured identity, explicit review/publication in both locales,
  live mode and the authoritative post-migration/runtime checks before ordinary
  storefront promotion. Remove setup secrets through the approved operator flow.
- Define interruption/retry/rollback behavior: a failed or abandoned bootstrap
  must remain closed, not reopen sales on demo after a retry or code rollback.

Until that design is approved, current release/checkout behavior remains as in
ISS-126. `MAINTENANCE_MODE` is useful existing infrastructure, not proof of a
complete new legal-bootstrap contract. Its current probe checks storefront,
readiness and admin HTTP status; it does not prove consent or owner onboarding.

### Security and operational boundaries

- Enforce policy in the shared server new-order path as well as every public
  transport; UI visibility, middleware paths and an operator's intended mode are
  not authorization. Include hostile direct-action/API requests in the tests.
- Keep session → `assertCan` for `legal:manage` before legal reads/input parsing,
  validation bounds, CAS, transactional audit and cache invalidation. Bootstrap
  must not grant non-owners owner-only rights or widen collaborator revenue/data
  access beyond the existing operational-only projection.
- Keep owner-setup secrets server-only and one-use; redact DB credentials,
  sessions, tokens, customer details and legal bodies from all evidence.
- Distinguish a temporary commerce-closed bootstrap state from the new-order
  legal guard. Decide how pre-existing payment sessions, provider callbacks and
  paused jobs recover safely during bootstrap; do not break settlement/replay or
  strand already-paid orders by accidentally applying new-consent checks to them.
- Tests must use the existing uniquely named, local-only disposable DB guard and
  real migrations/triggers. No destructive shared/production fixtures, schema
  trigger disabling, or widening of outage/journal exceptions to make tests pass.

## 4. Decisions required in the follow-up session

1. Is production demo checkout prohibited, limited to an explicitly isolated
   noncommercial demonstration, or intentionally permitted with documented owner
   acceptance? Record the chosen scope and who can authorize any exception.
2. What trusted context distinguishes production runtime, protected release CLI,
   preview, local and CI? What happens on missing/conflicting configuration?
3. How can the owner first authenticate, claim ownership and publish policies
   without permitting real sales or bypassing backup-before-expand?
4. Is a truly empty DB installation part of this change or a separate issue?
   Currently a missing `drizzle.__drizzle_migrations` table blocks. Retain that
   fail-closed behavior until an explicit first-install procedure proves a fresh
   DB, handles the journal within the approved workflow, and distinguishes it
   from an unmanaged/nonempty DB or outage. A bare `42P01` is not sufficient proof.
5. Confirm failure UX/status codes, rollout sequencing and rollback policy.
   Actual merchant copy/current-law review remains the owner's/counsel's work;
   software readiness must not be presented as legal certification.

## 5. Proposed acceptance criteria

Approve these before implementation; they are **not** retroactive changes to
ISS-126 or fulfilled by PR #72's existing CI.

- **PROD-LEG-AC-01** — Trusted, explicit production-context policy is defined and
  validated; local production-build/CI demos are distinguishable from production.
  Ambiguous production promotion does not silently downgrade enforcement.
- **PROD-LEG-AC-02** — Normal production release and new production checkout BLOCK on
  known demo even if base `canRelease` would warn; live requires all existing
  reviewed readiness checks. Dashboard, CLI and checkout agree on context/policy.
- **PROD-LEG-AC-03** — Both transports/variant types reject new orders without stock,
  booking or provider side effects; acceptance remains required on every request.
- **PROD-LEG-AC-04** — Existing settled/pending replay and immutable consent/history remain
  intact; cancelled retries/changed carts that create new orders are gated.
- **PROD-LEG-AC-05** — An approved first-owner/bootstrap path is rehearsed against a real
  0006 fixture; normal promotion cannot skip its strict gate. Any restricted
  bootstrap has separately evidenced access/closure, backup ordering and recovery.
- **PROD-LEG-AC-06** — Unknown mode, absent settings, outage, mismatched journal, partial or
  damaged schema (including zero documents/missing history) still fail closed.
  Empty-DB behavior is explicitly decided and tested, not silently broadened.
- **PROD-LEG-AC-07** — Owner review/CAS/audit, archive boundaries, immutable snapshots,
  outage identity disclosure and both-locale public warnings remain preserved.
- **PROD-LEG-AC-08** — Runtime/CLI config, operator procedures, API/theme contracts and
  docs are synchronized. No production secret/flag/data changes without separate
  authorization. Any architectural change receives an ADR before implementation.
- **PROD-LEG-AC-09** — Real PG, both checkout transports, CLI/workflow ordering and isolated
  browser tests prove positive/negative paths. Full CI Gates 1–6/6b and GitGuardian
  pass on the final source; baseline infrastructure exceptions remain explicit.

## 6. Test and evidence plan

| Context / condition | Required evidence if strict production policy is approved |
|---|---|
| Production + seeded demo/drafts | Both new-order entry points reject; CLI exits nonzero; ordinary deploy not reached; no order/reservation/provider mutation |
| Production + complete reviewed live data | Both locale reports pass; new product/booking orders persist server-derived live IDs/time |
| Production + live invalid/missing/tampered data or DB failure | BLOCK/503 without invented demo or client version trust |
| Local/CI/noncommercial preview demo, including `next start` | Explicit intended demo behavior remains reproducible; not classified solely by `NODE_ENV` |
| Existing paid/pending demo/live orders | Replays preserve original consent/session semantics after mode/policy changes |
| Cancelled retry / changed cart | Old evidence unchanged; any new order must pass current readiness/policy |
| Restricted owner bootstrap (if chosen) | Real owner registration/auth/claim/edit/review flow works; unauthorized actors denied; browser/API/direct actions cannot create orders; retries/rollback stay closed |
| Real 0006 / empty / ambiguous DB fixtures | Actual journal/hash/SQL evidence, backup-before-expand order, authoritative final gate; no destructive shared-table reset |

Start with fresh setup/doctor/verify baselines. Normal prerequisites: Node 20,
`npm ci`, the local PostgreSQL/MinIO/Mailpit stack, migrated development schema and
the two existing development commerce seeds (`npm run db:seed` and
`npx tsx scripts/seed.ts`) plus `npm run db:seed:legal`. Do not run commerce seeds
on production or overwrite `.env.local`. The local test role needs CREATEDB for
test-owned fixture databases; Chromium and its dependencies must be installed
(`npx playwright install --with-deps chromium`). The canonical browser config
starts the built app; do not reuse an unrelated server with different env/mode.

```bash
bash scripts/setup.sh
npm run doctor
npm run verify
npx vitest run tests/unit/legal-*.test.* tests/unit/compliance-*.test.* \
  tests/integration/legal-bootstrap.test.ts tests/integration/legal-release.test.ts \
  tests/integration/legal-admin.test.ts tests/integration/legal-documents.test.ts \
  tests/integration/checkout-consent.test.ts
npm run build
npx playwright test tests/e2e/legal-owner.spec.ts tests/e2e/legal-outage.spec.ts \
  tests/e2e/checkout-consent.spec.ts
```

Add context/guard/bootstrap tests before implementation and record their exact
commands in the follow-up report. Capture a failing regression then the restored
passing run, real DB/CLI results, per-step CI evidence and final-head security
checks. No secret values, policy bodies or customer data in reports/logs.
Existing local eight Mailpit/MinIO failures are known infrastructure exceptions,
not permission to skip service-backed CI or weaken tests.

Required durable evidence, traced to the proposed acceptance IDs:

| Acceptance | Evidence to retain in the follow-up verification report |
|---|---|
| PROD-LEG-AC-01/02 | Approved context truth table; unit env/mode matrix including missing/conflicting/spoofed inputs; real CLI exits and dashboard/checkout parity |
| PROD-LEG-AC-03/04 | Real-PG web/API product and booking results; before/after order, stock, booking and consent assertions; provider calls absent for rejected new orders; replay/validation/cancelled-retry negatives |
| PROD-LEG-AC-05/06 | Real journal/SQL fixture proof; backup/expand/seed/final-gate order; bootstrap access-denial and no-checkout E2E; failed/retried/rolled-back bootstrap stays closed; outage/empty/partial-schema regressions |
| PROD-LEG-AC-07/08 | Existing owner/history/public-warning regression results, security review, approved ADR/config contract, doc-touch and rollback checklist |
| PROD-LEG-AC-09 | Exact command/env prerequisites, exit codes and original failures; source SHA; CI run/job IDs and each Gate 1–6/6b/migration/security conclusion; sanitized artifacts |

### Proposed rollout / rollback plan for the follow-up

1. Approve policy/context/bootstrap and document compatibility before coding; this
   merge does not schedule a rollout or enable `RELEASE_GATE_ENABLED`.
2. Rehearse on disposable fixtures, then an explicitly authorized isolated
   deployment/DB if required. Verify real login/claim/edit and commerce closure,
   not just status probes. Keep evidence tied to the exact source/environment.
3. Obtain separate owner release authorization and establish production secrets,
   protected environment, backup and first-release checklist. Confirm actual DB
   journal directly through the approved release process; do not infer it from
   old reports. No out-of-workflow schema changes or automatic legal publication.
4. If approved, enter the restricted bootstrap, verify it is actually closed,
   complete owner review/live readiness, then run ordinary promotion and all
   12 legal smoke paths. Retain the target SHA, backup ID and gate reports.
5. If any check fails, retain the closed state. Roll back only to schema-compatible
   code whose checkout policy is safe for that state; reverting to pre-guard code
   must not reopen demo sales. Do not down-migrate or erase consent/history.
   Record recovery/retry evidence and require a new strict promotion check before
   reopening. The final operational steps depend on the approved design.

## 7. Non-blocking residuals to reconcile

- `LEGAL_ROUTES_ENABLED` is unused by release/smoke but still passed in
  `.github/workflows/contract-migration.yml`. PR #73's env manifest and
  `docs/operations/DEPLOYMENT.md` also describe it as active. Coordinate removal/
  documentation after both deliveries; do not modify another PR's branch from
  this task. This variable must not become a new legal-policy bypass.
- The fresh-empty-DB/missing-journal behavior is deliberately unresolved above;
  production's documented 7/7 (0000–0006) starting point is **not a new production
  DB query**. An authorized operator must confirm actual state before release.
- `RELEASE_GATE_ENABLED` and production variable values remain unverified and
  unmodified here. The established protected-environment/secrets/backup/checklist
  prerequisites and separate owner authorization still apply.

## 8. Required documentation and completion checklist

Update ISS-131/EPIC-012, ADR-032 (and a new ADR if architecture changes), legal and
compliance guides/domain, README, OPERATIONS/DEPLOYMENT, SECURITY, payments/
integration/API contracts, relevant owner/PAGES/THEMING specs, env manifest/sample/
doctor and first-release checklist according to the approved design/ADR-030.
Contact/newsletter work remains ISS-127, not bundled into this follow-up.

- [x] Risk, current behavior, merge sequencing decision and residuals logged
- [ ] Owner/product/legal policy and bootstrap design decided
- [ ] Proposed acceptance criteria finalized before implementation
- [ ] Production-context contract and any ADR approved
- [ ] Guard and safe bootstrap implemented without weakening existing invariants
- [ ] Negative/positive/replay/access/real-migration tests and evidence attached
- [ ] Required docs synchronized; final CI/GitGuardian green
- [ ] Separate production rollout authorization and merchant legal review recorded

**Do not mark this guard implemented or verified based on merging PR #72.**
