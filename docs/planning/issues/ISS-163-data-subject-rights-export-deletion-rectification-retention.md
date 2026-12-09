# ISS-163: Data-subject rights: export, deletion, rectification, retention

- **Issue**: ISS-163
- **Status**: Partially implemented — the account-linked export ships, with two ownership limits recorded (historical guest orders with null `user_id`, and newsletter-by-email until address ownership is verified). Deletion/anonymization, rectification, the ARCO inbox, and retention jobs remain.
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
- Self-serve profile/address edit in the account portal (ISS-144) covers email/name/phone; anything else goes to the ARCO inbox.

### ARCO inbox (admin)
- `/admin/arco`: list of requests (access/rectification/cancellation/opposition), due date (20 business days), status, response template link, audit rows.

### Retention
- Table in `OPERATIONS.md` + `docs/domains/compliance.md`: sessions 30d, jobs 90d, audit log 2y, orders/fiscal 5y, bookings 2y, newsletter until unsubscribe.
- Scheduled purge job (`jobs` engine) per table; dry-run mode first, then enforce.

## Acceptance criteria

- [ ] Export endpoint returns a complete bundle for the signed-in user (and 404s for others). — **Partial:** `GET /api/v1/account/export` is session-scoped with no target parameter; tests cover the bundle, cross-user exclusion, secret/staff-note exclusion, skipped deliverables, and `401`. Still missing: historical guest orders with null `user_id` and newsletter-by-email, both pending a verified ownership workflow.
- [ ] Deletion request → grace period → anonymization verified by integration test (financial records intact).
- [ ] ARCO inbox records requests, due dates, and responses; audit rows written.
- [ ] Retention table documented and enforced by scheduled jobs with dry-run evidence.
- [ ] Privacy notice links to the export/deletion UI once ISS-126 lands.

## Verification level

Integration (real DB) + E2E (account portal)

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field above.
2. `npx tsx scripts/sync-issue-plans.ts ISS-163 --dry-run` → review the diff.
3. `npx tsx scripts/sync-issue-plans.ts ISS-163 --apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
