# Compliance / Legal Documents (ISS-125/126)

## Scope and authority

The database is the identity/content source of truth (ADR-032). Typed packs are
**DRAFT — REQUIRES LEGAL REVIEW** seeds/fallbacks, not legal advice or a compliance
certification. The domain owns public reads, insert-only initialization, owner
editing/publication/audit, Mexico layering, checkout acceptance and release
readiness. Contact delivery/consent remain ISS-127 (Phase A/D); the contact **inbox** is
implemented — see the section below. There is no
public legal write API, rich-text CMS, RLS or CFDI/SAT invoicing implementation.

Operator guide: [LEGAL-COMPLIANCE.md](../guides/LEGAL-COMPLIANCE.md).

## Persistence and concurrency

Canonical source: `src/infrastructure/db/schema.ts`; generated migrations 0007
and additive `0008_legal_owner_consent.sql`.

| Table                     | Invariants                                                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `legal_settings`          | PK + `CHECK (id = 1)` singleton; DB-backed `demo`/`live`, JSON pack array, public identity and attribution. Positive integer `revision` is the compare-and-swap token for both identity and jurisdiction writes.                                                   |
| `legal_documents`         | Unique key/pack/locale, positive version, draft/published/archived state, bounded structured text, requirements and review/update attribution. Every owner transition increments version.                                                                          |
| `legal_document_versions` | Unique document/version; immutable publication content + review attribution and archive withdrawal boundaries. DB triggers reject UPDATE, DELETE and TRUNCATE; parent FK is RESTRICT. Snapshot actor UUIDs are immutable identifiers without user-delete cascades. |
| `admin_audit_log`         | Transactional identity before/after, pack/mode changes, initialization, draft/publish/archive/restore. Document audit includes content hash and lifecycle metadata, never policy titles/bodies or customer data.                                                   |
| `orders`                  | Nullable `privacy_version`, `terms_version`, `consent_accepted_at`; NULL preserves legacy/internal semantics. Public checkout writes server-derived acceptance atomically with order/reservations/addresses; replay never changes it.                              |

The service locks settings, then the document when relevant, in one transaction.
Expected revision/version is checked after locking, so concurrent editors cannot
lose updates. Settings changes serialize with publication. Any failure rolls back
both data and audit. History has no edit/delete application surface; privileged
PostgreSQL operators who can disable triggers remain a trusted boundary.

## Owner write path

`/[locale]/admin/settings/legal`: Identity, Jurisdiction, Documents, Readiness.
`/[locale]/admin/compliance`: read-only readiness with edit/per-field links.
Each route resolves `getCurrentUser()` and checks `legal:manage` before legal data
access; admins/customers/collaborators are rejected. Owner navigation uses the
same capability. Layout authorization is not the page/action security boundary.

`src/app/actions/legal.ts` checks the real session with `assertCan`, validates
bounded Zod inputs and delegates to `modules/compliance/editor.ts`. Identity
validation and readiness share pack requirements/format checks. Successful
mutations invalidate tag `legal` and both owner pages. Database exceptions return
a generic error without SQL, URLs or document contents. Input errors expose only
field/check IDs. A stale editor must reload/reconcile, not silently overwrite.

- Saving sets draft, increments version, and clears current review metadata.
- Preview renders current form values as plain text with safe interpolation; no
  persistence or publication occurs.
- Publication requires explicit owner attestation for the saved draft and uses
  the same evaluator to reject unresolved tokens, missing/invalid identity,
  placeholder copy and starter review banners, even in demo. It increments
  version and creates the immutable reviewed snapshot in the same transaction.
- Archive increments version and appends an immutable withdrawal boundary using
  the existing history status. Explicit `restoreLegalDocument` / **Restore to
  draft** requires archived state plus CAS, increments version, clears review and
  audits `legal.restore`. It never reactivates publications at/before that
  boundary; only a new reviewed publication does. A pre-revision archive gets
  its boundary transactionally on restore. History remains owner-only/read-only.

## Registry, packs and identity

`types.ts` defines keys/locales/public DTOs; `registry.ts` always enables base
and layers explicitly enabled packs. `config/legal-overrides.ts` remains typed
**document → pack → locale** copy/requirement overrides for defaults/seeds only:
it cannot overwrite DB rows or self-publish.

- Base: seven keys × both `en` and `es-MX` = 14 drafts: integral/simplified
  privacy, terms, cookies, shipping, refunds, accessibility.
- Mexico: `jurisdictionPacks: ["mx"]`, ten drafts overriding integral/simplified
  privacy, terms, refunds (including booking changes) and cookies. Spanish is
  primary in the editor; English is secondary. Shipping/accessibility remain
  base. Enabling inserts absent MX drafts; disabling restores base without
  deleting MX edits/history.
- MX requirements include RFC format, Mexican address/country/postal code, phone,
  contact/privacy/ARCO email and PROFECO name/URL. The pack contains the specified
  privacy/consumer/retracto/complaint/conditional recurring-charge review topics,
  not legal opinions. Booking copy discloses current reschedule enforcement
  limitations instead of promising nonexistent cutoff/availability checks.
- `identity.ts` allows brand fallback only in demo; live identity never silently
  inherits `storeConfig.brand`. `validation.ts` shares missing/placeholder/format
  checks between owner input and readiness; HTTP(S) URLs only.
- `interpolate.ts` supports identity tokens, `address` and `authority`. Unknown,
  malformed, missing or placeholder tokens become localized visible pending
  markers and remain observable to readiness. React escapes all stored text.

## Public read/render path

1. `readLegalBundle(locale)` uses a consistent, repeatable-read transaction for
   settings, locale/pack documents and latest published/archive history. The history
   query still runs with zero documents so missing tables cannot masquerade as
   known-demo readiness. Public/checker
   settings reads deliberately omit the new revision column: preflight can read
   legal data on schema 0007 **before** migration 0008 is applied.
2. Demo can display DB drafts/publications with a conspicuous banner. Live uses
   a row only with matching immutable reviewed history (content/version/reviewer/
   date), or a verified publication after the latest archive boundary while a
   draft is edited. A mismatched published row selects safe immutable history or
   a marked code draft, displays an integrity warning, and blocks readiness/new
   checkout even when the safe older snapshot is shown. Archived/missing/invalid/
   unpublished-without-history rows render marked code defaults.
3. Server-only `config/legal.ts` memoizes by locale and tag `legal`, TTL 60 seconds.
   Owner saves invalidate the tag. Readiness and checkout bypass this cache.
4. The locale layout passes public `LegalIdentity` strings to the footer/slot.
   When MX is active it renders the statutory legal/trade name, RFC, address,
   phone, email, website and authority block **outside** the replaceable footer.
   Unknown settings/DB failure, including cold starts, always retain a visible
   unavailable-identity block with pending fields: an unknown pack is never
   silently interpreted as MX disabled. No competing environment identity/pack
   authority is introduced. URLs are protocol-checked; text is never raw HTML.
5. `LegalDocumentPage` → `LegalDocumentView` → `LegalPageLayout` safely renders
   sections, the selected version and its actual date. Privacy/Terms screen
   overrides receive rendered children; the draft banner is outside overrides.

Routes remain `/[locale]/{privacy,terms,cookies,shipping,refunds,accessibility}`.
Simplified privacy is registry/editor data, not a seventh route. Cookie
preferences retain the existing banner and preference control.

An empty/unavailable DB never breaks public builds: defaults remain marked draft
and one generic diagnostic per continuous outage/process is logged (reset after
a successful complete read), not one warning per request. **Unknown mode is not demo clearance**:
`databaseAvailable`, `settingsAvailable` and an explicit known-mode check fail
readiness/checkout closed. A null/unknown runtime value is not coerced to demo.
Known demo settings with missing documents produce warnings.

## Consent and version contract

`getCurrentLegalVersions(bundle)` / server `getLegalVersions(locale)` dynamically
derive `pack/key/locale@version`, not an import-time constant. Client versions and
timestamps are not accepted as evidence. Future ISS-127 collection points reuse
this contract with their own server-side acceptance checks.

Web `checkoutAction` validates both checkbox values before cart work; API checkout
requires literal `acceptTerms: true` and `acceptPrivacy: true`, returning 422 for
missing/false/string values. Both call `createCheckoutSession`, which validates
again, validates the order input, and checks idempotent orders first. Only new
orders read an uncached legal bundle and resolve fresh acceptance. Live requires
ready reviewed policies with matching immutable snapshots. Unknown/unavailable
state returns `legal_unavailable` (API 503); web renders localized errors.

`orderService.checkout` persists consent in the order transaction. Existing
orders on idempotent replay retain the original values. Settled replay returns
`already_settled` even after legal becomes unready; a pending replay reuses its
original snapshot/session. A cancelled retry/changed cart requiring a new order
must pass current readiness. Product/booking variants share the same path. Known demo checkout remains
usable but prefixes IDs with `demo:` so later switching to live cannot make those
orders look like reviewed live acceptance. This is not newsletter/marketing consent.

## Shared readiness / release gate

`evaluateCompliance(bundle)` is the only set of rules. `report.ts` projects the
results for both locales; `readComplianceReport()` supplies the same uncached
consistent read to dashboard and CLI.

- Live: BLOCK missing/invalid/placeholder identity, unregistered packs, unresolved
  tokens, draft copy, missing/unreviewed publications or unmatched history.
- Demo: warnings, exit 0; never reported as live-ready.
- Unknown/null mode, missing settings, unavailable DB or absent/pooled direct URL: BLOCK, exit 1;
  never guess demo from environment or a seed script's presence.

`check-legal-compliance.ts --report <path>` uses an explicitly configured direct
URL and read-only connection; `--report` creates parent directories and contains
check/field IDs, not secret or
content values. `release-audit.sh` adds the section without altering ISS-118's
other rules. Preflight alone may defer an entirely absent legal schema if a
readable direct-DB journal exactly matches the committed applied prefix and
proves 0007 expand pending. All outages, ambiguous/missing journals, partial or
already-migrated broken schema and live failures still BLOCK. Workflow backup
still precedes migration/seed; the strict post-migration gate decides before
deploy. Standalone checker/audit never defer. All six public legal routes in both
locales are mandatory smoke (no `LEGAL_ROUTES_ENABLED` opt-in). A dry-run is not
clearance; no out-of-band manual migration/provisioning is prescribed.

Known-demo remains nonblocking under any runtime. **Production acceptance of
unreviewed demo orders is an open owner/product/legal decision**, not implicitly
approved by a passing gate or initial demo seed. No production settings/secrets
are configured by this code.

## Contact inbox (ISS-167)

Closes STOREFRONT-AUDIT **F-S01** (the form reported success for mail that never
left the box) and **F-S02** (the visitor's address became the `From` header, so
the form was a relay for arbitrary sender identities).

| Concern        | Contract                                                                                                                                                                          |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Persistence    | `contact_messages` (migration `0010`, expand phase). The row is written **before** the notification; a mail outage costs a notification, never the enquiry.                       |
| Notification   | From = `CONTACT_EMAIL` (or `storeConfig.brand.email`); **Reply-To = the visitor**. Both transports carry it (`Mailpit` `ReplyTo`, Resend `reply_to`).                             |
| Delivery state | `notification_status` ∈ `pending / notified / failed / skipped`, with `notification_error` and `notified_at` on the row. Never silent.                                            |
| Anti-abuse     | `website` honeypot (invisible to people and assistive tech) writes nothing; fixed-window limit of 5 submissions per 10 minutes per fingerprint (`modules/contact/rate-limit.ts`). |
| Inbox          | `/admin/contact`, capability `contact:manage` (admin + owner). Default view is `open` and **excludes spam**.                                                                      |
| State machine  | `open → read → replied`, `* → spam`, `spam → open`. Enforced in `updateContactMessageStatus`, one `admin_audit_log` row per real transition (`contact.message.status`).           |
| PII            | The visitor's address is stored only on the row it belongs to. It is never logged, and the rate-limiter key never touches the database.                                           |

Honesty rules that the implementation encodes:

- The server action returns `sent | stored | invalid | limited | unavailable`;
  the form renders a different banner for each. There is no unconditional
  `success: true` path.
- `POST /api/v1/contact` answers `202` when the row is stored (regardless of
  notification outcome), `429` when rate limited, `422` when invalid, and `503`
  only when the insert itself failed.
- A honeypot submission is answered with the same success shape as a real one —
  bots get no signal, and nothing is written.

Not covered: outbound reply handling, spam scoring, attachment uploads, and any
retry worker for `notification_status = 'failed'` (the row is visible in the
inbox, which is the compensating control).

## Data-subject export (ISS-163)

Access/portability is the first ARCO right implemented. `GET
/api/v1/account/export` returns one JSON bundle for the authenticated user.

| Concern          | Contract                                                                                                                                                                                                                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scope            | Every query is keyed by the session user id. There is no target-user parameter, so an authenticated caller cannot request another person's bundle. Unauthenticated → `401`.                                                                                                                    |
| Bundle           | Profile, orders with item/address snapshots and payment summaries, bookings, deliverable metadata, order consent receipts, and newsletter state once the address is verified.                                                                                                                  |
| Excluded         | Password/MFA secrets, sessions, payment provider ids/payloads, internal storage keys, staff-only `collaborator_notes`, and budget-skipped deliverable rows.                                                                                                                                    |
| Ownership limits | Newsletter rows are keyed only by email; they are included only when `users.email_verified_at` is set by a confirmed token. Historical web orders saved with a null `user_id` (pre-ISS-180) are not account data; they are fulfilled through an ARCO request with identity proof (ADR-043 §6). |
| Transport        | `Cache-Control: no-store` and `Content-Disposition: attachment`, so an intermediary never caches it and the browser downloads a file. The account security tab links to it.                                                                                                                    |
| Logging          | The bundle is never logged. The route emits nothing beyond the standard request id/correlation headers.                                                                                                                                                                                        |

## ARCO inbox (ISS-163)

The request row is the record. `privacy_requests` stores access, rectification,
cancellation, and opposition requests from three channels: an authenticated
account, email/offline (recorded by staff), or an operator. The state machine is
`received → in_review → awaiting_subject → resolved`, with `rejected` and
`cancelled` reachable from the active states. Terminal states cannot be reopened;
a new matter gets a new request.

| Concern        | Contract                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deadlines      | Response due 20 business days after creation; execution due 15 business days after that. Weekends are skipped; holidays are handled by an audited operator extension rather than a guessed calendar.                                                                                                                                                                                                                                                       |
| Closing        | Resolving or rejecting requires a response summary. That summary is the record of what was answered.                                                                                                                                                                                                                                                                                                                                                       |
| Identity       | Account requests are keyed by the session user id. Offline requests store the subject email with `user_id = NULL` until staff verify identity. No private-data endpoint accepts a target-user id.                                                                                                                                                                                                                                                          |
| Authorization  | `/admin/arco` requires `privacy:manage` (admin + owner). The page guard and every server action re-check it.                                                                                                                                                                                                                                                                                                                                               |
| Audit          | Every create/transition writes `admin_audit_log` with ids, type, status, and assignment only — never the request body or subject email.                                                                                                                                                                                                                                                                                                                    |
| Legal holds    | `privacy_legal_holds` + service store and audit holds. Retention enforces holds for orders, bookings, deliverables, privacy requests, account-deletion requests, contact messages, sessions, and audit rows; jobs, rate-limit buckets, webhook events, and email tokens are not hold-checked. Enforcement stays off until an audited hold control and run serialization exist. The inbox does not yet expose a hold control; do not insert holds directly. |
| Account intake | `GET/POST /api/v1/account/privacy-requests` is session-scoped and rate-limited per account (5 per hour). Response templates are at `/admin/arco/templates`.                                                                                                                                                                                                                                                                                                |

## Account deletion (ISS-163)

`POST /api/v1/account/deletion` requires the password (and TOTP when enabled)
plus the literal `DELETE`. It creates one `account_deletion_requests` row
scheduled 30 calendar days out; `DELETE` cancels it during the grace period.

| Concern           | Contract                                                                                                                                                                                                                                                                                                                                                   |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Blockers          | The request is refused while an order is `pending_payment`, `paid`, `processing`, or `shipped`, or while a booking is `pending`/`confirmed` in the future. The same rule is re-checked at execution and moves the request to `blocked`.                                                                                                                    |
| Roles             | Self-service is restricted to `customer`. Staff accounts require an owner-approved request.                                                                                                                                                                                                                                                                |
| Execution         | A delayed `privacy` job runs at the deadline, with a daily `executeDueAccountDeletions()` sweep as the safety net. A stuck `executing` row is reclaimed after one hour.                                                                                                                                                                                    |
| Anonymization     | Keeps the pseudonymous `users` row (`deleted+<uuid>@invalid`), order totals, line-item snapshots, and payment amounts. Nulls password/MFA, deletes sessions, clears order metadata/guest email, replaces address/booking PII, clears payment payloads, detaches deliverables after deleting their files, and marks a matching newsletter row unsubscribed. |
| Financial records | Totals and line items survive so the fiscal record remains accountable. Direct identifiers do not.                                                                                                                                                                                                                                                         |
| Audit             | Request, cancel, block, and completion events are written to `admin_audit_log` with ids and counts only.                                                                                                                                                                                                                                                   |

## Email verification and rectification (ISS-163)

Changing the account email requires the current password (and TOTP when enabled)
and a confirmation sent to the **new** address. `email_verification_tokens`
stores only a SHA-256 hash, expires after 24 hours, is single-use, and a new token
for the same purpose consumes the previous one. Confirming a change swaps the
email, stamps `users.email_verified_at`, revokes every session, and writes
`identity.email_changed`; a plain verification writes `identity.email_verified`.
The export includes newsletter state only after this proof.

### Staff-mediated corrections

An active rectification request opens a correction form at
`/admin/arco/[id]/rectify`. It updates only contact data on open records: the
guest email of an order with `user_id IS NULL`, one order address, or a
booking's customer name/email. Account emails change only through the verified
email flow. Financial totals, line items, payments, and booking
schedule/status are never rewritten. `privacy_requests` stores the target id
and changed field keys (not the values), and two audit rows record the action.

## Retention (ISS-163)

The policy table and purge job are documented in `OPERATIONS.md` and implemented in
`modules/privacy/retention.ts`. The daily `retention.purge` job is **dry-run by
default**; `RETENTION_MODE=enforce` requires owner sign-off and recorded dry-run
evidence. Each run loads active legal holds and skips held entities, reports
per-table due/applied/skipped counts, anonymizes old orders/bookings while keeping
financial totals and line items, and deletes or detaches old sessions, jobs,
webhooks, tokens, contact messages, deliverables, and closed request records.
Audit rows are append-only by trigger. The daily job reports the audit table as
skipped; purging audit requires both `RETENTION_AUDIT_PURGE=1` and
`--purge-audit`, uses `DATABASE_URL_UNPOOLED`, and must run as a superuser (or
table owner). Holds use the `admin_audit_log:<row id>` key.

## Privacy-page links

The privacy page renders an application-level “Your privacy rights” section that
links to the account security tab (export/deletion/verification) and the legal
`arcoEmail`. It does not rewrite the append-only legal notice body; a pack v2
body change remains an owner/legal review task.

## Verification and safe fixtures

```bash
npm run db:migrate
npm run db:seed:legal
npx vitest run tests/unit/compliance-*.test.* tests/unit/legal-compliance.test.tsx
npx vitest run tests/integration/legal-documents.test.ts tests/integration/legal-admin.test.ts tests/integration/checkout-consent.test.ts tests/integration/legal-release.test.ts
npx playwright test tests/e2e/legal-pages.spec.ts tests/e2e/legal-owner.spec.ts tests/e2e/checkout-consent.spec.ts
npm run verify
```

Tests use real PostgreSQL/session rows. Framework request/cache/i18n stubs are
limited to directly invoking server actions; the domain/DB/auth/provider absence
paths are real. Immutable-history fixtures roll back, never disable triggers.
CLI/concurrency tests create uniquely named, local-only schemas; they never clear
public tables. `legal-bootstrap.test.ts` uses actual migrations/journal/triggers
in a test-owned local database. Owner browser tests use a separate migrated DB,
app and cache, assert shared settings/documents/history/audit unchanged, then
drop only the guarded fixture DB. Repeated browser runs do not accumulate shared
immutable history. These fixtures require local `CREATEDB`, never remote URLs.

Evidence: [ISS-125](../../reports/ISS-125-VERIFICATION.md),
[ISS-126](../../reports/ISS-126-VERIFICATION.md).
