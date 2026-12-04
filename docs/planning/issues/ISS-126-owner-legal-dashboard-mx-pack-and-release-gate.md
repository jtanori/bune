# ISS-126: Owner legal dashboard, Mexico pack, consent capture, and compliance release gate

- **Issue**: ISS-126
- **Status**: Ready (planning complete; implementation not started)
- **Epic**: `EPIC-012`
- **Priority**: P1 (High) — `compliance`, `admin`, `security`, `release`
- **Subsystem**: `src/app/[locale]/admin/settings/legal/*`,
  `src/app/[locale]/admin/compliance/*`, `src/app/actions/legal.ts`,
  `src/modules/compliance/packs/mx/*`, checkout/contact/newsletter consent,
  `scripts/check-legal-compliance.ts`, `scripts/release-audit.sh`
- **GitHub**: TBD — create from this spec after the planning PR merges
- **Depends on**: ISS-125, ISS-118
- **Blocks**: ISS-127 (consent surfaces)

## Problem & audit evidence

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
| `legal_settings` has no mode | No distinction between starter demo and live enforcement | The starter must be usable without blocking local/CI, but production must block. |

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
     `ordersService.createOrder` and persist on the order.
   - headless API parity: `POST /api/v1/checkout`
     (`src/app/api/v1/checkout/route.ts`) also calls `createCheckoutSession`, so extend
     `ApiCheckoutSchema` with the same required `acceptTerms` / `acceptPrivacy`
     booleans; the server resolves versions from the active legal documents exactly like
     the web path, and missing acceptance is a 422. The API has no production consumers
     yet (production launch is this epic's goal), so this pre-launch contract change is
     intentional, not breaking.
3. Contact and newsletter consent fields are delivered in ISS-127 but use the same
   `CURRENT_LEGAL_VERSIONS` contract; do not hard-code version strings.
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
   mode.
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

- [ ] **ADM-LEG-AC-01**: `/admin/settings/legal` and `/admin/compliance` are owner-only;
      admin and customer sessions are rejected server-side, not just hidden in nav.
- [ ] **ADM-LEG-AC-02**: Identity edits persist, validate per active pack, and write
      `admin_audit_log` with before/after.
- [ ] **ADM-LEG-AC-03**: Document edits save as draft; preview renders without
      publishing; publish snapshots a version; version history is read-only.
- [ ] **ADM-LEG-AC-04**: Optimistic concurrency prevents a stale editor from
      overwriting a newer version.
- [ ] **ADM-LEG-AC-05**: Enabling `mx` adds the required fields and Spanish-primary
      documents; disabling it restores `base` behavior without deleting content.
- [ ] **ADM-LEG-AC-06**: Checkout requires terms/privacy acceptance on both entry points;
      the server rejects a missing acceptance; the order stores `privacy_version`,
      `terms_version`, and `consent_accepted_at`. This covers `POST /api/v1/checkout`:
      `ApiCheckoutSchema` requires consent acceptance, missing acceptance returns 422,
      and API-created orders persist the same consent columns.
- [ ] **ADM-LEG-AC-07**: `check-legal-compliance.ts` exits 1 in live mode for missing
      identity, placeholders, missing `mx` fields, or draft/unpublished active documents;
      exits 0 in demo mode with the same fixture.
- [ ] **ADM-LEG-AC-08**: `release-audit.sh` includes the legal section and fails on a
      BLOCK result; ISS-118 behavior is unchanged otherwise.
- [ ] **ADM-LEG-AC-09**: The readiness page and CLI use the same `evaluateCompliance()`
      result; a unit test proves parity.
- [ ] **ADM-LEG-AC-10**: No CFDI/SAT code or claims are introduced.
- [ ] **ADM-LEG-AC-11**: All templates remain marked `DRAFT — REQUIRES LEGAL REVIEW`
      until the owner reviews them; live mode cannot publish a draft silently.
- [ ] **ADM-LEG-AC-12**: ADR-030 Doc-Touch Matrix files are updated; PAGES_SPEC,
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

## Verification

```bash
npm run db:migrate
npx vitest run tests/unit/legal-readiness.test.ts tests/unit/legal-documents.test.ts
npx vitest run tests/integration/legal-admin.test.ts tests/integration/checkout-consent.test.ts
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

- [ ] Owner-only admin routes and server actions implemented
- [ ] Identity/document editor with draft/publish/version history
- [ ] `mx` pack and statutory footer block added
- [ ] Checkout consent columns and validation added
- [ ] Readiness evaluator shared by admin and CLI
- [ ] `check-legal-compliance.ts` wired into `release-audit.sh`
- [ ] ADR-030 Doc-Touch Matrix files updated
- [ ] `bash scripts/verify.sh` green (or CI green with documented exception)
- [ ] Status moved to Verification, not Done, until evidence is attached
