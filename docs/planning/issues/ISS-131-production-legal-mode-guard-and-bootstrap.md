# ISS-131: Guided first-run setup wizard (owner → disclaimer → legal editors → GO LIVE)

- **Issue**: ISS-131
- **Status**: **Implemented** (2026-12-05) — see §6. Wizard ships with no enforcement gate, per §0
- **Epic**: [EPIC-012](../epics/EPIC-012-legal-compliance-and-communications.md)
- **Priority**: P1 — replaces the deferred production guard; unblocks first-run onboarding
- **Subsystems**: compliance readiness/consent, checkout, owner bootstrap, release/maintenance workflows, deployment configuration/docs
- **GitHub**: tracked by this repository spec and [PR #72](https://github.com/jtanori/com/pull/72); no separate GitHub issue has been created
- **Depends on**: ISS-126 delivery; ISS-118/ISS-128 release contracts; coordination with ISS-129 / PR #73; owner/product/legal decisions below
- **Blocks**: relying on a production-only live-mode guard for real sales (no such guard exists yet)
- **References**: ADR-021, ADR-029, ADR-030, ADR-032; [legal operator guide](../../guides/LEGAL-COMPLIANCE.md)

## 0. Owner direction — 2026-12-05 (supersedes the deferral)

The follow-up session happened. The owner's instruction, verbatim:

> we can provide the tools but we can not force anyone on how to run their
> business, we should not be that strict on this matter, we should guide the
> user and let them know there are things they have to take care before going
> live, but they can go live anytime, who are we to force them do it
> differently? … My stake is to simplify the whole thing, I see no gain in
> enforcing this when it can be bypassed by pasting or writing whatever they
> want in the legal matters.

The reasoning is sound and it kills the original framing: any hard block can be
satisfied by pasting arbitrary text into the editor, so a hard block protects
nobody while breaking a legitimate preview deployment. **The deliverable is a
guided setup wizard, not an enforcement gate.**

### What this replaces

| Original question | Answer now |
|---|---|
| Must a production runtime be `live`? | **No.** Production may sit in `demo`. No hard block, no build-time refusal. |
| How is a demo deployment acknowledged? | The wizard records an explicit, audited acceptance of *our* disclaimer. |
| How does an empty install reach `live`? | Wizard step 1 (owner claim) → step 2 (legal editor) → step 3 (GO LIVE). The earlier "registration is not on the maintenance bypass list" problem disappears because the wizard is the documented path and it owns the account-creation step. |

### What the wizard is (WordPress-installation model)

Four steps, resumable, visible in the admin at `/admin/setup` until complete:

1. **Take ownership** — create/claim the owner account (token + email allowlist,
   unchanged ISS-124 machinery), with the zero-owner lock so it happens once.
2. **Accept our disclaimer** — one screen, plain language: *we provide the
   software; reviewing your terms/privacy against your jurisdiction is your
   responsibility; demo content is not legal advice; nothing here is a
   certification.* Stored as an audit row (`legal.disclaimer_accepted`) with
   actor, version of the disclaimer, timestamp, and IP hash.
3. **Review the legal editors** — deep-link straight to identity + both
   documents (`en`, `es-MX`), pre-filled with the visible draft banner. The
   operator may edit, publish, or skip.
4. **GO LIVE confirmation** — plain statement of what "live" means and what is
   still missing, then one button. **It works even with drafts and placeholders**
   — the wizard warns, it does not block. Publishing real copy remains possible
   afterwards from `/admin/settings/legal`.

The wizard never publishes copy on the merchant's behalf, never marks anything
reviewed, and never implies legal sufficiency.

### What must stay (non-negotiable, and unchanged by this direction)

- The **draft/placeholder banner** on public pages stays everywhere it is
  today, including in `live` if copy was never replaced.
- **Outage / unknown-mode / damaged-schema fails closed** exactly as now — that
  is a data-integrity rule, not a business rule. The wizard only changes what
  happens to a *known, readable* `demo` state.
- Consent records stay versioned, server-resolved and `demo:`-prefixed, so a
  demo-era acceptance can never masquerade as live consent later.
- `publishLegalDocument` keeps its review validation; the wizard does not
  bypass it.

### One deviation from "let them go live anytime", and why

**Settled orders must not retroactively become un-replayable**, and **bookings
must not be sold while stock/booking config is empty**. So the GO LIVE button
gates `demo → live`, but never blocks: (a) replaying a paid/pending order,
(b) cancelling or rescheduling, (c) reading legal pages, (d) taking owner
actions. Those are durability promises, not business policy.

## 1. Acceptance criteria

- **SETUP-AC-01** — `/admin/setup` exists for admin/owner, is resumable, and
  shows incomplete state in the admin nav until finished.
- **SETUP-AC-02** — Step 1 uses the existing owner-claim machinery unchanged
  (token, email allowlist, rate limit, zero-owner lock); a second owner cannot
  be created through the wizard.
- **SETUP-AC-03** — Step 2 records a versioned disclaimer acceptance as an
  audit row with actor, disclaimer version, timestamp and IP hash; the version
  is displayed on screen.
- **SETUP-AC-04** — Step 3 links to identity + both locales' editors with the
  draft banner visible; skipping is allowed and recorded.
- **SETUP-AC-05** — Step 4 states what `live` means, lists every remaining
  readiness warning, and **completes even when drafts/placeholders remain**.
  It must not be blocked by `evaluateCompliance`; it must *show* it.
- **SETUP-AC-06** — After completion, public pages still show the draft banner
  if copy was never replaced, and checkout still records `demo:`-prefixed
  consent for any order taken before the switch.
- **SETUP-AC-07** — No path through the wizard or afterwards makes settled or
  pending orders un-replayable, or blocks cancel/reschedule/legal reads.
- **SETUP-AC-08** — Unknown mode, unreadable settings, DB outage and damaged
  schema still fail closed (unchanged behaviour, regression-tested).
- **SETUP-AC-09** — The wizard is documented in `docs/operations/` and in the
  first-run section of `README.md`, and its state is exported to the release
  evidence bundle.

## 2. Removed from scope by this direction

- The production-mode guard and the `isProductionClassified` enforcement point
  described in earlier drafts of this spec (§3.4/§3.6 are kept only as the
  rejected alternative and the reasoning).
- Any notion of blocking a production deployment in `demo`.
- The `LEGAL_DEMO_ACKNOWLEDGED` / audited-acknowledgement flag — the wizard's
  step 2 acceptance replaces it with something users actually see.

## 3. Test and evidence plan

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

## 4. Non-blocking residuals to reconcile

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

## 5. Required documentation and completion checklist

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

## 6. Implementation (2026-12-05)

| Piece | Path |
|---|---|
| Wizard state + audit writes | `src/modules/setup/wizard.ts` |
| Server actions | `src/app/actions/setup.ts` |
| Page (four steps, resumable) | `src/app/[locale]/admin/setup/page.tsx` |
| Admin nav entry with incomplete marker | `src/app/[locale]/admin/layout.tsx` |
| Disclaimer text + version | `src/config/legal-disclaimer.ts` |
| CLI state reader | `scripts/setup-state.ts` |
| Operator doc | `docs/operations/SETUP.md` |
| Unit tests | `tests/unit/setup-wizard.test.ts` (7) |

### How each acceptance criterion is met

- **SETUP-AC-01** — `/admin/setup` is owner-only (`legal:manage`), reads its
  state from the database so it is resumable across deploys, and marks the nav
  entry with a dot until complete (`data-incomplete`).
- **SETUP-AC-02** — step 1 *links* to the existing `/owner-setup` flow instead
  of reimplementing it, so the token, email allowlist, rate limit and
  zero-owner lock stay in one place.
- **SETUP-AC-03** — the acceptance is an append-only `admin_audit_log` row with
  actor, disclaimer version, timestamp and a salted IP **hash** (not the
  address). The exact wording is stored alongside the version, so a later edit
  to the disclaimer file cannot silently rewrite what was accepted.
- **SETUP-AC-04** — step 3 deep-links to the legal editors and records that
  they were opened; skipping leaves the step "pending" rather than blocking
  anything after it.
- **SETUP-AC-05** — step 4 renders every failing readiness check and then
  submits. `goLive` never consults readiness to decide whether to proceed; it
  re-reads the settings revision, calls `saveLegalJurisdiction`, and writes a
  `setup.went_live` row carrying the warning list and whether it was
  acknowledged.
- **SETUP-AC-06** — going live does not touch the draft banner. It stays
  visible until the draft copy is replaced; `demo:`-prefixed consent rows taken
  before the switch are unchanged.
- **SETUP-AC-07** — nothing in the wizard writes to orders or bookings. The
  replay/cancel/legal-read paths are untouched (regression-covered by the
  existing checkout-consent suite).
- **SETUP-AC-08** — unknown mode / unreadable settings / damaged schema still
  fail closed in the ordinary gates. The *wizard page* degrades to a warning
  instead of a 500, which is a UI decision, not a weakening: `readSetupState`
  reports `mode: "unknown"` and the CLI prints the same.
- **SETUP-AC-09** — `docs/operations/SETUP.md` plus a README section. State is
  exportable via `scripts/setup-state.ts --json` for the evidence bundle.

### Two decisions worth recording

`readSetupState` swallows read failures for the owner count and audit rows and
reports `mode: "unknown"` rather than propagating. The wizard must answer
"where am I?" precisely when the database is broken. This does not touch the
fail-closed gates — `evaluateCompliance` and `resolveCheckoutConsent` are
unchanged and still refuse.

`goLive` routes through `saveLegalJurisdiction` rather than updating
`legal_settings` directly. That function already serializes on the settings row,
checks the revision, seeds absent jurisdiction drafts and writes the
`legal.jurisdiction` audit projection; a second write path would be a second
place for those invariants to drift. The wizard adds an audit row, not a write
path.

### Not done here

- A browser E2E for the wizard (needs a disposable DB + Chromium; this sandbox
  has no Docker). The unit tests cover the two decisions a refactor is most
  likely to invert: version-scoped acceptance and GO-LIVE-proceeds-anyway.
- Wiring the wizard state into the `release-audit` markdown bundle. `--json` is
  the interface; the formatter is a separate change.

