# ISS-163: Data-subject rights: export, deletion, rectification, retention

- **Issue**: ISS-163
- **Status**: Partially implemented — the account-linked export, ARCO request inbox, account-deletion lifecycle, verified-email rectification, and the retention job ship. Staff-mediated order corrections and E2E coverage remain; retention enforcement is gated. Decisions are recorded in [ADR-043](../../adr/ADR-043-data-subject-rights-and-retention.md).
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: P1 — `compliance`, `privacy` (LFPDPPP ARCO)
- **Subsystem**: new `src/modules/privacy/**`, `src/app/[locale]/account/page.tsx`, new `src/app/[locale]/admin/arco/`, `src/app/api/v1/account/export/route.ts`, `docs/domains/compliance.md`, `docs/operations/OPERATIONS.md`
- **GitHub**: #84 — https://github.com/jtanori/com/issues/84
- **Depends on**: ISS-126 (legal pack + consent persistence), ACCOUNT-AUDIT U-C05 (identity linking)
- **Blocks**: Production launch in Mexico (LFPDPPP rights are mandatory)
- **Source**: `docs/planning/GLOBAL-AUDIT.md` (canonical cross-references preserved)

## Problem

GLOBAL-AUDIT **G-G01, G-G04**: no data-subject rights are implemented.

- No account deletion, no data export, no rectification workflow, no retention schedule.
- `users` has no name/phone/address columns (ACCOUNT-AUDIT), so even manual fulfilment is partial.
- `orders`, `deliverables`, `bookings` are retained forever.
- Legal pages are TODO templates (correctly bannered) and `ISS-126` is unstarted.
- Strength to build on: `legal_document_versions` is append-only with triggers rejecting UPDATE/DELETE, and the legal identity registry already carries `arcoEmail`.

## Scope

### Export (access / portability)
- `GET /api/v1/account/export` → JSON bundle: profile, orders (snapshots), bookings, deliverables metadata, newsletter state, consent receipts. Owned-user check identical to the existing 404-masking pattern.

### Deletion (cancellation)
- Two-step: request (re-auth + typed confirmation) → 30-day grace with a banner → anonymize.
- Anonymization keeps financial records: `users.email` → `deleted+<uuid>@invalid`, `passwordHash`/`mfaSecret` nulled, sessions deleted; `orders` keep totals + line snapshots but `customer_email`/addresses are scrubbed; `bookings.customerName/customerEmail` scrubbed; `deliverables` detached (`userId` null) with a note.
- Refuse deletion while an order is `pending`/`paid` with an open booking (explain why, offer support).

### Rectification
- **Scope correction (ADR-043):** `users` has no name/phone columns, and ISS-144 is admin pagination in this repository. Rectification therefore covers a verified email change plus staff-mediated corrections of contact data on open orders/bookings. Financial/line-item snapshots stay immutable; anything else is recorded in the ARCO inbox.

### ARCO inbox (admin)
- `/admin/arco`: list of requests (access/rectification/cancellation/opposition), due date (20 business days), status, response template link, audit rows.
- Account holders can create and list their own requests through `/api/v1/account/privacy-requests`; staff can record offline/email requests in the inbox.
- **Scope correction (ADR-043):** the request form lives in the inbox and account API first; a dedicated account-page form and response-template links follow with the rectification phase.

### Retention
- Table in `OPERATIONS.md` + `docs/domains/compliance.md`: sessions 30d, jobs 90d, audit log 2y, orders/fiscal 5y, bookings 2y, newsletter until unsubscribe.
- Scheduled purge job (`jobs` engine) per table; dry-run mode first, then enforce.

## Acceptance criteria

> **Approved amendments (ADR-043).** These were agreed before the remaining phases, not after implementation.
>
> - **AC-1:** account-linked data is complete for the signed-in subject. There is no target-user parameter, so “404 for others” becomes “401 unauthenticated and cross-subject reads are impossible.” Historical guest orders (`user_id IS NULL`) and newsletter-by-email are fulfilled through ARCO/verified-email flows, not by unverified matching.
> - **AC-3:** rectification covers verified email change and staff-mediated corrections of contact data on open records. Name/phone do not exist in `users`, and ISS-144 is unrelated to account profiles in this repository.
> - **AC-5:** the app-level privacy page section links to the controls; the append-only legal notice body is a separate owner/legal review.

- [ ] Export endpoint returns a complete bundle for the signed-in user (and is inaccessible for others). — **Partial:** `GET /api/v1/account/export` is session-scoped with no target parameter; tests cover the bundle, cross-user exclusion, secret/staff-note exclusion, skipped deliverables, and `401`. Newsletter state is included only after verified email (implemented); historical guest orders remain ARCO-only.
- [x] Deletion request → grace period → anonymization verified by integration test (financial records intact). — `account_deletion_requests`, re-auth + `DELETE` confirmation, 30-day grace/cancel, commerce blockers, delayed `privacy` job + daily sweep, and DB anonymization ship with integration coverage (financial totals retained, PII/files/sessions removed, idempotent rerun). The account page has E2E coverage for request/cancel; execution is covered at the integration level.
- [ ] ARCO inbox records requests, due dates, and responses; audit rows written. — **Partial:** `privacy_requests` + `/admin/arco` + `/api/v1/account/privacy-requests` ship with the state machine, 20+15 business-day anchors, legal holds, capability gating, and audit rows. Verified email change ships; staff-mediated order/booking corrections and response templates remain.
- [ ] Retention table documented and enforced by scheduled jobs with dry-run evidence. — **Partial:** policy table + daily `retention.purge` job + CLI + dry-run/enforce gate ship. Integration coverage proves dry-run counts without mutation, enforcement deletes/anonymizes, held rows survive, and reruns are idempotent. Production enforcement still requires `RETENTION_MODE=enforce`, owner sign-off, and recorded evidence; audit purge is skipped unless run with an elevated role.
- [x] Privacy notice links to the export/deletion UI once ISS-126 lands. — The privacy page renders an application-level rights section linking to `/account?tab=security` and the legal `arcoEmail`; the append-only notice body remains an owner/legal review (ADR-043).

## Verification level

Integration (real DB) + E2E (account portal)

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-163 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-163 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
