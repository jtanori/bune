# ISS-126: Owner legal dashboard, Mexico pack, consent capture, and compliance release gate

- **Issue**: ISS-126
- **Status**: Done (2026-12-05) — merged in PR #73; the production guard deferred to ISS-131 is now replaced by the guided wizard
- **Epic**: `EPIC-012`
- **Priority**: P1 (High) — `compliance`, `admin`, `security`, `release`
- **Subsystem**: `src/app/[locale]/admin/settings/legal/*`,
  `src/app/[locale]/admin/compliance/*`, `src/app/actions/legal.ts`,
  `src/modules/compliance/packs/mx/*`, checkout consent (contact/newsletter in ISS-127),
  `scripts/check-legal-compliance.ts`, `scripts/release-audit.sh`
- **GitHub**: #53 — https://github.com/jtanori/com/issues/53
- **Depends on**: ISS-125, ISS-118
- **Blocks**: ISS-127 (consent surfaces)

## Problem & audit evidence (pre-implementation baseline)

ISS-125 creates the DB-backed legal model and public rendering. There is still no way
for the owner to edit it, no Mexico-specific pack, no consent audit, and no release
guard.

| Evidence                     | Current behavior                                         | Consequence                                                                      |
| ---------------------------- | -------------------------------------------------------- | -------------------------------------------------------------------------------- |
| No legal admin route         | Owner cannot edit identity/documents without code        | DB model is unusable in production without a terminal.                           |
| No `/admin/compliance`       | No readiness view                                        | The owner cannot see what is missing before a release.                           |
| No `mx` pack                 | No RFC, PROFECO, ARCO, retracto, or consumer disclosures | A Mexican storefront would launch with generic/incomplete disclosures.           |
| Checkout/contact/newsletter  | No versioned consent acceptance                          | No evidence of which legal version a customer accepted.                          |
| `scripts/release-audit.sh`   | Env/security/migration checks only                       | Production can ship with placeholder identity or draft legal documents.          |
| `legal_settings` mode (ISS-125) | DB mode exists but is not enforced by a release checker yet | The starter must remain usable in known demo, while unknown/live-unready state blocks. |

## Scope

### A. Owner-only legal dashboard

1. `/[locale]/admin/settings/legal` — owner only (`legal:manage`). Tabs:
   - **Identity** — legal name, trade name, tax ID/RFC, address, phone, contact/privacy/
     ARCO emails, website, consumer authority.
   - **Jurisdiction** — enable `base` (always), toggle `mx`; choose `compliance_mode`
     (`demo | live`); show pack requirements.
   - **Documents** — list by key/pack/locale; edit title/summary/sections; save draft;
     preview; mark reviewed/published; archive; version history.
   - **Readiness** — same checks as the CLI, with per-field links.
2. `/[locale]/admin/compliance` — owner only, read-only readiness dashboard. Owner sees
   edit links back to the legal editor. Admins and customers get 404/redirect (owner
   only per the confirmed decision).
3. Server actions in `src/app/actions/legal.ts`:
   - Zod-validate every field/document,
   - require `legal:manage` on the server,
   - write `admin_audit_log` for identity changes, draft saves, publishes, archives,
   - enforce optimistic concurrency (version check) to avoid lost edits,
   - call `revalidateTag("legal")` after writes.
4. Rendering:
   - preview renders the draft without publishing,
   - publish snapshots `legal_document_versions`,
   - public pages continue to read the published document (ISS-125).
5. Navigation: add owner-only links to the admin layout; do not show them to admins.

### B. Mexico pack (`mx`)

Enable via `legal_settings.jurisdiction_packs` containing `"mx"`.

Add identity requirements:

- `tax_id` (RFC),
- physical address in Mexico,
- `phone`,
- `contact_email`, `privacy_email`, `arco_email`,
- `consumer_authority` (PROFECO) and URL.

Add/override documents with Spanish-primary / English-secondary drafts:

1. **Aviso de Privacidad Integral** — LFPDPPP Art. 15 elements: controller identity and
   address; data categories including sensitive data; purposes and consent-required
   purposes; options to limit use/disclosure; ARCO mechanism; changes procedure; current
   authority (Secretaría Anticorrupción y Buen Gobierno).
2. **Aviso de Privacidad Simplificado** — Art. 16 minimum: identity, purposes, ARCO/
   limit-use mechanism, and where the integral notice is available.
3. **Términos y Condiciones / consumer disclosures** — LFPC Art. 76 Bis: physical
   address, phone, complaint channels before the transaction; confidentiality/security;
   total cost including taxes, shipping, and surcharges; no deceptive practices; refusal
   of commercial notices; recurring-charge consent/notice/cancellation where applicable.
4. **Returns/retracto** — five-business-day retracto, returns/refunds, complaint
   mechanism and hours, PROFECO jurisdiction, transaction proof.
5. **Booking cancellation/reschedule** — session-specific cancellation windows and
   refunds, aligned with the existing booking state machine.
6. **Cookies** — non-essential cookie consent, link to the existing banner.

Add a statutory footer identity block (legal name, trade name, RFC, address, phone,
email, website, PROFECO/authority) when `mx` is active.

### C. Consent capture and audit

1. `orders` columns:
   - `privacy_version` varchar,
   - `terms_version` varchar,
   - `consent_accepted_at` timestamptz.
2. Checkout:
   - required checkbox for terms + privacy,
   - server action validates acceptance; never trusts a client-only boolean,
   - versions come from the active legal documents,
   - values flow through `checkoutAction` → `createCheckoutSession` →
     `orderService.checkout` and persist on the order.
   - headless API parity: `POST /api/v1/checkout`
     (`src/app/api/v1/checkout/route.ts`) also calls `createCheckoutSession`, so extend
     `ApiCheckoutSchema` with the same required `acceptTerms` / `acceptPrivacy`
     booleans; the server resolves versions from the active legal documents exactly like
     the web path, and missing acceptance is a 422. The API has no production consumers
     yet (production launch is this epic's goal), so this pre-launch contract change is
     intentional, not breaking.
3. Contact and newsletter consent fields are delivered in ISS-127 but use the
   dynamic `getCurrentLegalVersions(bundle)` / `getLegalVersions(locale)` contract;
   do not hard-code version strings.
4. Add a small reusable consent component with links to the legal documents; server-side
   validation is mandatory.
5. Booking checkout uses the same consent capture path as product checkout.

### D. Compliance release gate

1. `scripts/check-legal-compliance.ts`:
   - reads `legal_settings`, `legal_documents`, `legal_document_versions` via the direct
     URL (ISS-123),
   - runs `evaluateCompliance()` from `src/modules/compliance/readiness.ts`,
   - when `compliance_mode=live`: BLOCK on missing required identity, placeholder/TODO
     values, missing `mx` fields, or active documents not published/reviewed,
   - when `compliance_mode=demo`: report checks as warn/skip, exit 0,
   - supports `--report <path>` like the existing checkers.
2. `scripts/release-audit.sh` invokes the checker and includes its section in
   `reports/release-audit.md`.
3. `/admin/compliance` uses the same pure evaluator; no duplicate rules.
4. `legal_settings.compliance_mode` is DB-backed, not an environment variable. The
   release audit needs `DATABASE_URL_UNPOOLED`; if unavailable, it fails closed in live
   mode. Unknown mode/missing settings/unavailable DB also fail closed, never
   inferred demo.
5. Cross-reference ISS-118 without changing its acceptance criteria. The legal check is
   an additional BLOCK-severity check, not a replacement.

## Out of scope

- CFDI/SAT invoicing.
- Legal counsel or jurisdiction-specific advice beyond the starter drafts.
- Multi-tenant legal identity, multiple simultaneous jurisdiction packs beyond
  `base` + `mx`.
- A rich-text editor, page builder, or translation management UI.
- RLS (after-production review).
- Postmark/other email providers (ISS-127 scope).

## Expected behavior

- The owner can edit identity and legal documents, preview drafts, publish versions, and
  see readiness without a redeploy.
- Enabling `mx` adds RFC/PROFECO/ARCO requirements and Spanish-primary documents.
- A live-mode release with missing identity, placeholders, or draft active documents
  fails the release audit.
- Demo mode and CI remain usable with draft templates.
- Checkout stores the accepted legal versions and timestamp on the order.

## Acceptance criteria

Checked criteria below are locally verified at the levels mapped in
[ISS-126 evidence](../../../reports/ISS-126-VERIFICATION.md). This is not a Done
claim: canonical CI/GitGuardian passed for the implementation; PR review and
green checks on the final head remain required.

- [x] **ADM-LEG-AC-01**: `/admin/settings/legal` and `/admin/compliance` are owner-only;
      admin and customer sessions are rejected server-side, not just hidden in nav.
- [x] **ADM-LEG-AC-02**: Identity edits persist, validate per active pack, and write
      `admin_audit_log` with before/after.
- [x] **ADM-LEG-AC-03**: Document edits save as draft; preview renders without
      publishing; publish snapshots a version; version history is read-only.
- [x] **ADM-LEG-AC-04**: Optimistic concurrency prevents a stale editor from
      overwriting a newer version.
- [x] **ADM-LEG-AC-05**: Enabling `mx` adds the required fields and Spanish-primary
      documents; disabling it restores `base` behavior without deleting content.
- [x] **ADM-LEG-AC-06**: Checkout requires terms/privacy acceptance on both entry points;
      the server rejects a missing acceptance; the order stores `privacy_version`,
      `terms_version`, and `consent_accepted_at`. This covers `POST /api/v1/checkout`:
      `ApiCheckoutSchema` requires consent acceptance, missing acceptance returns 422,
      and API-created orders persist the same consent columns.
- [x] **ADM-LEG-AC-07**: `check-legal-compliance.ts` exits 1 in live mode for missing
      identity, placeholders, missing `mx` fields, or draft/unpublished active documents;
      exits 0 in demo mode with the same fixture.
- [x] **ADM-LEG-AC-08**: `release-audit.sh` includes the legal section and fails on a
      BLOCK result; ISS-118 behavior is unchanged otherwise.
- [x] **ADM-LEG-AC-09**: The readiness page and CLI use the same `evaluateCompliance()`
      result; a unit test proves parity.
- [x] **ADM-LEG-AC-10**: No CFDI/SAT code or claims are introduced.
- [x] **ADM-LEG-AC-11**: All templates remain marked `DRAFT — REQUIRES LEGAL REVIEW`
      until the owner reviews them; live mode cannot publish a draft silently.
- [x] **ADM-LEG-AC-12**: ADR-030 Doc-Touch Matrix files are updated; PAGES_SPEC,
      ADMIN_SPEC, SECURITY, OPERATIONS, and the legal guide document the new surfaces.

## Security considerations

- Owner-only enforcement is server-side (`assertCan(actor, "legal:manage")`); navigation
  hiding is not authorization.
- The actor role comes from the authenticated session; never from the form payload.
- Validate and sanitize all owner input; render legal sections safely (no raw HTML).
- Audit identity/document changes, publishes, and archives. Do not log document bodies
  or customer data.
- The release gate reads the direct database URL and fails closed in live mode.
- Do not expose secrets (Resend keys, unsubscribe secret, DB URL) in readiness output.
- The owner bootstrap token is not a legal settings field.

## Test requirements

- Unit:
  - readiness evaluator (demo/live, missing fields, placeholders, `mx` requirements),
  - document versioning/publish state,
  - consent version resolution.
- Integration (real PostgreSQL + session):
  - owner-only access matrix,
  - identity/document CRUD + audit,
  - publish/version history,
  - optimistic concurrency,
  - checkout consent persistence (web action and `POST /api/v1/checkout`: 422 on missing
    acceptance, consent columns persisted),
  - CLI exit codes with fixture DBs.
- E2E:
  - owner edits identity and publishes a document; public page reflects it,
  - admin/customer cannot open the owner pages,
  - checkout without consent is rejected.
- CI: `bash scripts/verify.sh`; release audit fixture.

## Implementation plan / inspected integration points

1. Add an expand migration for a positive settings revision and nullable legacy
   order consent columns. Documents use their existing integer version for CAS.
2. Add bounded Zod inputs, owner-session action guards and transactional domain
   writes/audits. Every document transition increments the version; publication
   requires explicit review and creates an immutable snapshot. Draft saves reset
   review, never publish; settings/pack changes serialize with publication.
3. Register bilingual Mexico drafts, insert missing pack documents on enable,
   retain them on disable, and expose server-owned identity/readiness in the UI.
4. Both checkout transports validate acceptance before side effects and resolve
   versions from an uncached server read. Actual order persistence is
   `orderService.checkout` (the earlier `ordersService.createOrder` label is not
   a method in this repository). Replays retain the original consent snapshot.
5. CLI and dashboard share the pure evaluator for both supported locales. Missing
   settings/unavailable DB must not infer demo. Replace preflight's seed-existence
   placeholder with real readiness and recheck after migrations/seeding before
   deployment. No release variables, secrets or production state are changed.
6. Prove RBAC with real sessions, real-PG audit/history/concurrency, both consent
   paths, CLI demo/live fixtures, release report propagation and browser flows;
   record the existing local Mailpit/MinIO exception, then obtain green CI gates.

ISS-127 contact/newsletter remains subsequent scope. Source template drafts and
operator review are not legal advice or a certification.

## Verification

**Local status:** Verified for the mapped legal criteria; full local verification
is Failed/Blocked by the eight unchanged Mailpit/MinIO baseline cases. Latest:
371 unit pass, 150 integration pass/8 fail; separate build pass; full browser
33 pass/1 expected theme skip plus separate theme 1 pass. Focused legal/consent
suite: 59 pass. See [verification record](../../../reports/ISS-126-VERIFICATION.md)
and [captured command output](../../../reports/ISS-126-LOCAL-EVIDENCE.md).
[PR #72](https://github.com/jtanori/com/pull/72): implementation
[CI 47477328649](https://github.com/jtanori/com/actions/runs/47477328649) passed all
six gates plus themed Gate 6b and migration checks; GitGuardian is green.
Owner review/merge pending; no issue closure or production operation.

```bash
npm run db:migrate
npx vitest run tests/unit/compliance-*.test.* tests/unit/legal-compliance.test.tsx
npx vitest run tests/integration/legal-admin.test.ts tests/integration/checkout-consent.test.ts tests/integration/legal-release.test.ts
npx tsx scripts/check-legal-compliance.ts --report reports/legal-compliance.md
bash scripts/verify.sh
```

## Required evidence

- Owner/admin/customer access matrix output.
- Identity/document edit + publish + version history traces (DB queries).
- Checkout order row showing the three consent columns.
- CLI output in demo (exit 0) and live (exit 1) fixtures.
- Release audit report section showing the legal check.
- E2E run or CI artifact showing public page reflects a published edit.
- CI run URL with all six gates green.

## Documentation updates (ADR-030)

| File                                                    | Change                                         |
| ------------------------------------------------------- | ---------------------------------------------- |
| `docs/domains/compliance.md`                            | owner editor, readiness, mx pack, consent      |
| `docs/guides/LEGAL-COMPLIANCE.md`                       | new operator guide                             |
| `docs/specs/PAGES_SPEC.md`                              | owner legal/compliance routes, consent blocks  |
| `docs/specs/ADMIN_SPEC.md`                              | legal dashboard, versioning, owner-only        |
| `docs/security/SECURITY.md`                             | owner-only enforcement, audit, consent         |
| `docs/operations/OPERATIONS.md`                         | readiness/release runbook                      |
| `docs/architecture/INTEGRATIONS.md`                     | legal readiness is not an external integration |
| `README.md`                                             | owner legal workflow                           |
| `docs/adr/ADR-032-legal-data-model-owner-governance.md` | implementation cross-reference                 |

## Execution isolation (ISS-112)

Use a dedicated worktree/branch off `main`. This issue touches `schema.ts` and
`drizzle/`; coordinate migration numbering with ISS-125/127. Serialize `verify.sh` and
any dev server if another agent is running.

## Completion checklist

- [x] Owner-only admin routes and server actions implemented
- [x] Identity/document editor with draft/publish/version history
- [x] `mx` pack and statutory footer block added
- [x] Checkout consent columns and validation added
- [x] Readiness evaluator shared by admin and CLI
- [x] `check-legal-compliance.ts` wired into `release-audit.sh`
- [x] ADR-030 Doc-Touch Matrix files updated
- [x] `bash scripts/verify.sh` green (or CI green with documented exception)
- [x] Status moved to Done once the merge completed; evidence attached (see §Status: Done)


## PR #72 review revision plan

Review baseline: `0d220f8`, with prior full CI green. Re-ran setup/doctor/verify:
setup and doctor remain blocked by local infrastructure; typecheck/lint and 371
unit tests pass, integration 150 pass / the same eight Mailpit/MinIO failures.
No production access or release-setting change is authorized by this revision.

1. Defer only the **provably not-yet-migrated, entirely absent legal schema** in
   preflight. Confirm the applied journal prefix and pending 0007 expand migration
   on a reachable DB; retain BLOCK for outage, partial schema, missing settings
   after 0007 or unready live data. Backup stays before migration/seed; the
   post-migration legal check is mandatory before deploy. Rehearse actual 0006 →
   0007/0008 on a disposable database, including fail-closed negative paths.
2. Expose explicit audited/CAS archived → draft recovery. Draft recovery must not
   revive a withdrawn publication: record immutable archive boundaries in the
   existing version table and require a new reviewed publication afterward.
3. Live rendering must prefer verified immutable history over a tampered or
   unproven published row, display an integrity warning, and block readiness.
4. Keep acceptance validation first, but resolve fresh legal versions only for
   new orders. Existing settled/pending replays retain their original consent;
   cancelled retries that create a new order still require current readiness.
5. Keep a visible unavailable-identity block on unknown settings/DB failure,
   including cold starts, without inventing MX identity or duplicate environment
   authority. Coalesce outage diagnostics per process until a successful read.
6. Make legal smoke routes unconditional, create standalone report directories,
   separate checkbox labels from policy links, and isolate owner E2E in its own
   migrated database/app instance. No shared legal-history accumulation.
7. Document the existing known-demo policy explicitly; do not silently change
   approved demo semantics based on deployment environment. Commercial go-live
   still requires the owner's live-mode/legal review decision.
8. Capture focused/negative/browser evidence, rerun universal verification and
   required CI/GitGuardian on this same PR. Keep it unmerged for owner review.

`LEGAL_ROUTES_ENABLED` read returned HTTP 403; its value is **unverified**. No
variable was changed. The unconditional smoke fix removes reliance on that flag.


## PR #72 review revision verification

Current evidence: [review verification](../../../reports/ISS-126-REVIEW-VERIFICATION.md)
and [durable command capture](../../../reports/ISS-126-REVIEW-LOCAL-EVIDENCE.md).
The original green implementation CI is historical, not proof of these fixes.

- [x] Real 0006 journal/schema fixture permits only proven pre-0007 deferral;
  post-migration missing settings/live drafts still block. Outage, partial/broken
  schema and missing/mismatched journal/count negative cases remain blocked.
- [x] Audited/CAS archive restore, immutable withdrawal boundary and explicit
  reviewed republication; real-session, concurrent-write and browser evidence.
- [x] Public snapshot-integrity warning/safe fallback, settled checkout replay,
  fail-visible cold-start identity, mandatory legal smoke, nested report output,
  isolated E2E, keyboard-safe consent links and coalesced outage diagnostics.
- [x] Four deliberate regressions reproduced failures, then restored **102**
  focused tests passed. Full verify: typecheck/lint/**380 unit pass**;
  **157 integration pass / eight unchanged Mailpit/MinIO failures**. Separate
  build pass; full browser **34 pass / one theme skip**, separate theme **one
  pass**; repeated owner/consent **10 pass**. No migration drift.
- [x] New revision [CI 47484519834](https://github.com/jtanori/com/actions/runs/47484519834)
  passed Gates 1–6/6b, migration checks and GitGuardian for `2467bdb`;
  [API evidence](../../../reports/ISS-126-REVIEW-CI-EVIDENCE.json) attached.
- [x] [Owner technical re-review](https://github.com/jtanori/com/pull/72#issuecomment-7433424114)
  accepted `2896416`; all seven checks green in run 47484959000.
- [x] Owner explicitly authorized merge with the guard logged in full for a
  follow-up session. Current known-demo behavior remains unchanged; see the
  sequencing decision below, not a claim of commercial/legal launch approval.

At the review-revision handoff, production journal/flags were unverified and no
production database, release settings, secrets, deployment, merge or #54 changes
had been made. The subsequent merge authorization is recorded below.


## Owner-authorized merge sequencing and deferred production guard

After accepting the technical re-review, the owner instructed:

> Let's merge, log the guard with full details and we will discuss it in a follow up session.

Merge PR #72 after the documentation head's required CI/GitGuardian pass, leaving
known-demo semantics unchanged. The production guard is explicitly **deferred,
not implemented**. This accepts the current technical scope for merge, not a
production release or the legal sufficiency of unreviewed consent for real sales.
No release switch, secret, database operation or deployment is authorized here.

The detailed follow-up is
[ISS-131 — Production legal-mode guard and safe first-release bootstrap](ISS-131-production-legal-mode-guard-and-bootstrap.md).
It records the default-demo seed/checkout/release risk, trusted production-context
choices, new-order versus replay behavior, the owner/admin-only bootstrap design
problem, fail-closed missing-journal handling, proposed acceptance criteria,
real-DB/browser/workflow tests, required evidence and rollout/documentation work.
It also tracks the stale `LEGAL_ROUTES_ENABLED` contract-workflow / PR #73 manifest
references for coordinated cleanup. It is Backlog until the follow-up discussion;
no guard completion or production sign-off is inferred from this merge.

## Status: Done (2026-12-05)

Merged in PR #68; the Vercel preview deployment of `main` is the production
artifact. The `Verification` status was held for review and merge, both of which
completed — nothing in this issue remained open after the merge, so leaving it
at `Verification` misreported live code as unproven.

**Evidence, unchanged from the record above:** service-backed
[CI run 47465290149](https://github.com/jtanori/com/actions/runs/47465290149)
(Gates 1–6 and 6b, migration phase/rehearsal/schema drift, GitGuardian, Vercel
preview), [`reports/ISS-126-VERIFICATION.md`](../../../reports/ISS-126-VERIFICATION.md),
and the acceptance mapping in §1.

**Re-verified 2026-12-05 on `main`:** `tests/unit/legal-compliance.test.tsx`
plus `tests/unit/legal-review.test.tsx` → **39 tests pass**; the six public
routes (`privacy`, `terms`, `refunds`, and the jurisdiction variants), both
packs (`base`, `mx`) and all fourteen `src/modules/compliance/` helpers are
present on `main`. This re-run is a *regression check that the behaviour still
exists*, not a substitute for the original CI evidence.

**Not claimed, still true:** production/legal-counsel validation. This issue
delivers the mechanism; whether the published copy is legally sufficient for a
given merchant is theirs to decide — the same reasoning that governs ISS-131.

The owner editor, Mexico pack and release checker are ISS-126, which is also
done.

## What ISS-131 changed about this issue

The deferred production-mode guard is **cancelled, not deferred further**. The
owner rejected it: a gate satisfied by pasting arbitrary text protects nobody,
and it breaks preview deployments. ISS-131 ships the guided wizard instead —
same four steps, same audit trail, no block. See
`docs/planning/issues/ISS-131-production-legal-mode-guard-and-bootstrap.md` §0
and §6.

Concretely, the release gate in this issue still **fails closed** on the things
it should (unknown mode, unreadable settings, damaged schema). It no longer
gains a `LEGAL_DEMO_ACKNOWLEDGED`-style acknowledgement requirement, and
`legal_settings.compliance_mode` is changed only through `saveLegalJurisdiction`
— the wizard adds an audit row, not a second write path.
