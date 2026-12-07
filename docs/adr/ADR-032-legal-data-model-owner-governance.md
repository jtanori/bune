# ADR-032: Legal Data Model, Owner Governance, and Compliance Release Gate

- **Status**: Proposed — this planning PR is the acceptance review
- **Date**: 2026-12-04
- **Issues**: ISS-124, ISS-125, ISS-126, ISS-127
- **Epic**: EPIC-012
- **Supersedes**: ADR-018 for legal/compliance documents (ADR-018 remains valid for
  static informational pages)
- **Updates**: ADR-003 (Neon pooled/direct connections), ADR-005 (owner role and
  role-source-of-truth rule), ADR-029 (expand/contract migrations)

## Context

Commerce Starter currently renders Privacy, Terms, Cookies, and Shipping from
`messages/*.json` through `LegalPageLayout`. The legal identity shown to customers
comes from `src/config/store.config.ts`, which is bundled for the client. That model
has four problems:

1. **No runtime control.** Changing a legal document or the merchant identity requires
   a code change and redeploy.
2. **No version history or approval trail.** There is no way to distinguish a draft
   from a reviewed document, and no audit record of who changed what.
3. **No jurisdiction layer.** Mexico-specific requirements (RFC, PROFECO, ARCO,
   retracto, consumer disclosures) cannot be enabled without editing page code.
4. **No release guard.** A production deployment can ship with placeholder identity,
   draft legal text, an unconfigured email provider, or an unsafe migration.

The business is deployable on Vercel with Neon PostgreSQL. Neon’s pooled endpoint runs
PgBouncer in transaction mode, which is compatible with the current Drizzle +
`postgres.js` stack only after the client stops using prepared statements and caps its
per-instance pool. Migrations must use Neon’s direct endpoint. These are production
configuration requirements, not new architecture decisions; they are recorded as
updates to ADR-003 and ADR-029.

Mexican requirements that shape the model:

| Source                                                           | Requirement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Consequence                                                                                                                                   |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| **LFPDPPP** — new law DOF 2025-03-20, last reform DOF 2025-11-14 | Privacy notice must identify the controller and address; list data categories including sensitive data; distinguish purposes requiring consent; explain how to limit use/disclosure; provide ARCO mechanisms; explain how changes are communicated (Art. 15). Electronic collection needs a simplified notice with at least Art. 15(I)–(IV) plus where the integral notice is available (Art. 16). Consent may be express or tacit; financial/patrimonial data requires express consent; consent is revocable (Art. 7). New purposes need new consent (Art. 11). ARCO requests: response within 20 days, execution within 15 days, free of charge (Arts. 31, 34). The authority is the Secretaría Anticorrupción y Buen Gobierno (Art. 2, XV). | `base` pack needs integral + simplified privacy notices. `mx` pack adds ARCO contact, retention/blocking language, and the current authority. |
| **LFPC Art. 76 Bis** — reformed DOF 2025-12-12                   | Before the transaction, the provider must disclose physical address, telephone numbers, and complaint/query channels; protect confidentiality; describe security characteristics; avoid deceptive practices; disclose total cost including taxes, shipping, and payment surcharges; honor refusal of commercial notices; for recurring charges, obtain express consent, give at least five days’ notice before renewal, and allow immediate cancellation.                                                                                                                                                                                                                                                                                      | Terms, refunds, and consumer-disclosure sections; newsletter opt-in/opt-out; recurring-charge language where applicable.                      |
| **NMX-COE-001-SCFI-2018** (referenced by Art. 76 Bis)            | Terms should identify trade name, brand, legal name, physical address in Mexico, RFC, telephone/social channels, email/website; explain the five-business-day retracto, returns/refunds, complaint mechanism and hours, PROFECO jurisdiction, payment/billing, and transaction proof.                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `mx` identity fields and statutory footer block.                                                                                              |
| **Cookies / tracking**                                           | Non-essential cookies require consent; essential cookies are exempt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | The existing cookie banner remains; legal documents link to it; readiness checks verify the banner is enabled.                                |

All starter templates are **DRAFT — REQUIRES LEGAL REVIEW**. They are not legal advice.
CFDI/SAT invoicing is explicitly out of scope for this decision.

## Decision

### 1. Legal identity and documents live in the database

The database is the source of truth. Code defaults are a fallback and seed source, not
the production authority.

```
legal_settings (singleton)
  compliance_mode            demo | live
  jurisdiction_packs         jsonb (for example ["mx"])
  legal_name, trade_name, tax_id
  address_line1, address_line2, city, state, postal_code, country
  phone, contact_email, privacy_email, arco_email, website
  consumer_authority, consumer_authority_url
  updated_by, updated_at

legal_documents (current row per key/pack/locale)
  document_key, pack, locale, version, status
  title, summary, sections jsonb
  required_identity_fields jsonb
  last_reviewed_at, reviewed_by, updated_by
  created_at, updated_at
  unique(document_key, pack, locale)

legal_document_versions (append-only history)
  id, document_id, version, status
  title, summary, sections jsonb
  created_by, created_at, reviewed_by, reviewed_at
```

- `status` is `draft | published | archived`. A document may only be published after
  owner review.
- Public pages render the published document for the active pack and locale. In `demo`
  mode, draft documents render with a visible banner.
- `getLegalBundle(locale)` caches with tag `legal`; owner saves call
  `revalidateTag("legal")`.
- If the tables are empty or the database is unavailable, the renderer falls back to
  typed code defaults so builds and prerenders do not fail. The fallback is always
  marked draft.

### 2. Layered jurisdiction packs

- `base` is always enabled: privacy (integral and simplified), terms, cookies,
  shipping, refunds (physical returns plus booking/session cancellation), and
  accessibility.
- `mx` is opt-in through `legal_settings.jurisdiction_packs`. It adds RFC, PROFECO,
  ARCO email, Mexican address expectations, consumer e-commerce disclosures, the
  five-business-day retracto, and Spanish-primary templates.
- Documents are overridable by key in `src/config/legal-overrides.ts`; enabling a pack
  never requires editing the engine.
- Interpolation tokens (`{{legalName}}`, `{{address}}`, `{{taxId}}`,
  `{{arcoEmail}}`, `{{consumerAuthority}}`, and similar) resolve from
  `legal_settings`. Missing or placeholder values are surfaced by readiness checks and
  never silently rendered as raw tokens.

### 3. Owner is the only role that can administer legal/compliance data

- Add `owner` to the role model. `owner` inherits every `admin` capability and adds
  `legal:manage` and `owners:manage`.
- Only an owner may assign or revoke `owner`.
- An admin cannot modify an owner row, even to demote it.
- The last active owner cannot be demoted or deactivated.
- Owner-only surfaces: `/[locale]/admin/settings/legal` and
  `/[locale]/admin/compliance`.
- Every legal edit, publication, owner change, and contact-inbox administrative action
  writes an `admin_audit_log` row.

Authorization is always derived server-side from the authenticated session joined to
`users`. A role is never accepted from a request body, form field, cookie payload,
header, JWT claim, or client state. The only role-like value accepted from a form is
the **target** role in the user-management action; that value is validated against an
allowlist and the actor’s capabilities, never used to authorize the actor.

### 4. Application-level protection, not RLS, for this release

Legal identity is public data; secrets remain in environment variables. The tables are
protected by owner-only capabilities, server-action guards, database constraints, and
the audit log. PostgreSQL RLS is deferred: Neon’s pooled endpoint runs PgBouncer in
transaction mode, which does not support session-level `SET`/state, and RLS policies
that depend on session variables are therefore a poor fit. RLS remains an
after-production review item for multi-tenant deployments.

### 5. Compliance readiness is a release gate

- `legal_settings.compliance_mode` is `demo` by default and `live` when the owner is
  ready to enforce readiness.
- `/admin/compliance` shows the same checks as `scripts/check-legal-compliance.ts`.
- In `live` mode, the release gate blocks when required identity fields are missing,
  placeholders remain, or an active document is not published and reviewed.
- In `demo` mode, checks are visible but non-blocking.
- `scripts/release-audit.sh` invokes the legal checker and records the result in
  `reports/release-audit.md`.

### 6. Consent is versioned

- Orders record `privacy_version`, `terms_version`, and `consent_accepted_at`.
- Newsletter subscribers record `status`, `consent_version`, `subscribed_at`, and
  `unsubscribed_at`.
- Contact messages record `consent_version` and `privacy_accepted_at`.
- Versions come from the active legal documents, so changing a document is auditable.

### 7. Email and communications are operational configuration

Resend is the production email provider. Mailpit remains the local/CI capture
transport. `EMAIL_PROVIDER=resend|mailpit` is explicit; production fails closed when
Resend is selected without `RESEND_API_KEY`. Mailpit is rejected in production unless
an explicit staging override is set. No Postmark adapter, provider contract, console
provider, or `List-Unsubscribe` headers are introduced in this scope. Newsletter
messages carry a visible unsubscribe link: an HMAC-SHA256 token over the normalized
email, consent version, and issue timestamp, with a server-side maximum age.

### 8. Database changes are expand/contract and deploy-safe

- Migrations run from the GitHub-driven release workflow against Neon’s direct
  endpoint, not from a Vercel build.
- Additive/expand migrations ship before code that depends on them. Destructive
  changes ship only in a later contract migration, after the previous code is gone and
  a backup/branch exists.
- A field is not dropped or renamed in the same migration that introduces its
  replacement. New and legacy fields are dual-written during the transition.
- Rollback means redeploying the previous code against the expanded schema; no data is
  lost. Drizzle does not generate automatic down migrations.
- A `MAINTENANCE_MODE` switch is available for the rare breaking migration that cannot
  be made backward-compatible. It returns 503 for storefront pages while keeping
  admin, login, health, and readiness endpoints reachable.

## Consequences

- The owner can change legal identity and documents without a redeploy, with history
  and audit.
- Legal content is public by design; database credentials and email keys remain
  environment secrets.
- The owner role is security-sensitive: bootstrap, last-owner protection, and
  admin-to-owner escalation are covered by integration tests.
- The legal tables add migrations, seeds, cache invalidation, and a new admin surface.
- The `mx` pack is a starter template, not a substitute for Mexican counsel.
- CFDI/SAT invoicing, multi-jurisdiction packs, RLS, and a full CMS are out of scope.

## Alternatives considered

| Alternative                                                      | Why rejected                                                                                                                                                                                       |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep identity/documents in environment variables                 | Requires redeploy for every change, no version history, no review state, and mixes public identity with secrets.                                                                                   |
| Keep legal documents in Git-tracked Markdown (ADR-018)           | Good for static informational pages, but cannot support owner editing, per-locale drafts, version history, or jurisdiction packs. ADR-018 remains for informational content.                       |
| Add a headless CMS dependency                                    | Adds an external service, credentials, and failure modes for a single-tenant starter; the owner editor is a small structured form, not a CMS.                                                      |
| PostgreSQL RLS now                                               | Neon pooled transaction mode does not support the session-state pattern RLS would need; app-level owner guards plus audit are sufficient for a single-tenant deployment. Revisit after production. |
| Separate ADRs for legal data, owner governance, and release gate | The decisions are one coupled system: the model determines the gate, and the gate is only meaningful with owner governance. One ADR keeps the contract reviewable.                                 |

## ISS-125 implementation cross-reference

The legal model/base pack/public read slice is implemented in
`src/modules/compliance/*`, `src/config/legal.ts`, and generated migration
`0007_legal_documents.sql`. The migration adds database triggers to enforce
append-only version history, including rejection of direct UPDATE/DELETE/TRUNCATE;
snapshot actor UUIDs remain immutable identifiers without user-delete cascades.
The singleton uses both a primary key and `CHECK (id = 1)`.

Live reads retain the latest published snapshot while a draft is being edited;
missing/invalid/unavailable content uses visibly marked code defaults. Unknown
mode during a DB outage is not release-ready. Server cache tag `legal` includes
locale and expires after 60 seconds. `getLegalVersions(locale)` derives the
consent-version projection from that active bundle, not an import-time constant.
No owner write UI, Mexico pack, consent capture or release-checker wiring is
claimed by this slice; those remain ISS-126.

See [compliance domain](../domains/compliance.md) and
[verification record](../../reports/ISS-125-VERIFICATION.md).

## ISS-126 implementation cross-reference

`actions/legal.ts`, `compliance/editor.ts` and the owner settings/compliance
routes implement session-derived owner authorization, bounded validation,
transactional auditing and draft/preview/review/publication/archive/restore/history.
Archive appends an immutable withdrawal boundary in the existing versions table;
CAS-guarded restore increments version and clears review without reactivating old
publication. No additional migration or mutable-history operation is required.
Generated expand migration `0008_legal_owner_consent.sql` adds settings revision
(default 1, positive constraint) and nullable legacy order acceptance columns.
Every document transition increments its existing version; settings/document
locks plus expected revision/version reject stale concurrent writes. Publication
requires explicit attestation and creates immutable reviewed history. Document
audit uses content hashes/metadata, not bodies; identity audit stores public
business before/after fields. No dependency or external legal service was added.

Mexico is opt-in with ten Spanish/English override drafts; disabling retains
content. Its statutory identity is outside the theme footer override. Booking
copy explicitly describes current state-machine behavior and the existing lack
of automatic reschedule cutoff/availability revalidation; it does not promise
unimplemented automation or legal certification.

Both checkout transports require server-validated terms/privacy acceptance
(API 422 when absent). After input/idempotency validation, only a new order
resolves uncached active versions and server time. Settled/pending replays keep
the original snapshot even when legal readiness later fails; cancelled retries
that need a new order are gated again. Order insertion stores the snapshot; replay never rewrites it.
Known demo versions are prefixed `demo:` to distinguish them from reviewed live
consent. NULL legacy values are not backfilled. Live/unknown-unavailable state
fails closed before order/reservation/payment side effects (API 503).

`readComplianceReport` feeds both locales into the same pure evaluator for owner
readiness and the direct read-only CLI. Matching immutable reviewed history is
required. Missing settings and unknown/null runtime mode cannot imply demo.
The release audit adds the gate;
preflight now reads actual data, and release rechecks after migration/seed before
deploy. Preflight reads omit the additive revision column to remain compatible
with schema 0007 during an upgrade. An entirely absent legal schema qualifies for
a pre-backup deferral only when a readable direct-DB journal exactly matches the
committed applied prefix and proves 0007 expand pending, with all legal tables
absent. Backup remains before expand/seed, followed by the strict legal gate before
deploy. No exception applies to outages, missing/ambiguous journals, partial or
already-migrated broken schema or the standalone checker/audit. No out-of-band
manual provisioning is prescribed; dry-run is explicitly not clearance.
No release variable, production secret or database is changed by implementation.

Guide: [LEGAL-COMPLIANCE](../guides/LEGAL-COMPLIANCE.md).
Evidence: [ISS-126 verification](../../reports/ISS-126-VERIFICATION.md).
Communications/newsletter/contact remain ISS-127.

### PR #72 review hardening

Live rendering verifies immutable content/version/reviewer/date, not just a row's
published flag. A mismatch uses safe history or a marked draft, displays a warning,
and still blocks readiness. The latest archive boundary prevents restored drafts
from silently reviving withdrawn copy. On unknown settings/outages the statutory
identity region stays visible with explicit pending/unavailable information even
on a cold start, without a second environment authority. Consent policy links
are outside checkbox labels. Legal smoke routes are unconditional in both locales.

**Open product/legal decision:** production runtime alone does not reject known-
demo consent. The specified demo WARN/exit-0 behavior and `demo:` order identifiers
are unchanged. Whether production may accept unreviewed demo orders still requires
explicit owner/product/legal approval; a seeded demo row is not that approval.
Owner-authorized sequencing is to merge PR #72 with current semantics, log the
full guard/bootstrap follow-up in
ISS-131 (the guard/bootstrap follow-up, merged into #57 and now closed; its
spec was retired with the spec tree per ADR-037),
and discuss its design later. This deferral does not approve a new architecture,
production deployment or merchant legal policy.

## References

- `docs/adr/ADR-003-database-access-orm.md`
- `docs/adr/ADR-005-authorization-rbac.md`
- `docs/adr/ADR-018-content-management.md`
- `docs/adr/ADR-029-database-migration-workflow.md`
- `docs/planning/epics/EPIC-012-legal-compliance-and-communications.md`
- ISS-123 through ISS-127 specs under `docs/planning/issues/`
