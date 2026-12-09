# ISS-163: Data-subject rights: export, deletion, rectification, retention

- **Issue**: ISS-163
- **Status**: Done (2026-12-09) — the account-linked export, ARCO inbox, account-deletion lifecycle, verified-email change, staff-mediated contact corrections, response templates, and retention jobs ship with integration + E2E coverage. Retention enforcement (`RETENTION_MODE=enforce`) and audit purging (`RETENTION_AUDIT_PURGE=1` with an elevated maintenance credential) remain owner-gated operational switches; see Evidence. Decisions are recorded in [ADR-043](../../adr/ADR-043-data-subject-rights-and-retention.md).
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

- **Scope correction (ADR-043):** `users` has no name/phone columns, and ISS-144 is admin pagination in this repository. Rectification covers a verified email change plus staff-mediated corrections of contact data on open orders/bookings. Financial/line-item snapshots stay immutable.
- Staff lane: `/admin/arco/[id]/rectify` corrects the guest email of an order with `user_id IS NULL`, one order address, or a booking's name/email on open records only (`pending_payment|paid|processing|shipped`; bookings `pending|confirmed`). `privacy_requests` stores the target id and field keys; audit rows carry ids/names only.

### ARCO inbox (admin)

- `/admin/arco`: list of requests (access/rectification/cancellation/opposition), due date (20 business days), status, response template link, audit rows.
- Account holders can create and list their own requests through `/api/v1/account/privacy-requests`; staff can record offline/email requests in the inbox.
- Approved response templates ship at `/admin/arco/templates`; the account API remains the self-service intake.

### Retention

- Table in `OPERATIONS.md` + `docs/domains/compliance.md`: sessions 30d, jobs 90d, audit log 2y, orders/fiscal 5y, bookings 2y, newsletter until unsubscribe.
- Scheduled purge job (`jobs` engine) per table; dry-run mode first, then enforce. Audit rows purge only with `RETENTION_AUDIT_PURGE=1` and an elevated maintenance credential; the daily job reports them skipped.

## Acceptance criteria

> **Approved amendments (ADR-043).** These were agreed before the remaining phases, not after implementation.
>
> - **AC-1:** account-linked data is complete for the signed-in subject. There is no target-user parameter, so “404 for others” becomes “401 unauthenticated and cross-subject reads are impossible.” Historical guest orders (`user_id IS NULL`) and newsletter-by-email are fulfilled through ARCO/verified-email flows, not by unverified matching.
> - **AC-3:** rectification covers verified email change and staff-mediated corrections of contact data on open records. Name/phone do not exist in `users`, and ISS-144 is unrelated to account profiles in this repository.
> - **AC-5:** the app-level privacy page section links to the controls; the append-only legal notice body is a separate owner/legal review.

- [x] Export endpoint returns a complete account-linked bundle for the signed-in user (and is inaccessible for others). — `GET /api/v1/account/export` is session-scoped with no target parameter; tests cover the bundle, cross-user exclusion, secret/staff-note exclusion, skipped deliverables, and `401`. Newsletter state is included only after verified email. Historical guest orders (`user_id IS NULL`) are not account data and are fulfilled through ARCO with identity proof (ADR-043 §6); the AC is amended accordingly.
- [x] Deletion request → grace period → anonymization verified by integration test (financial records intact). — `account_deletion_requests`, re-auth + `DELETE` confirmation, 30-day grace/cancel, commerce blockers, delayed `privacy` job + daily sweep, and DB anonymization ship with integration coverage (financial totals retained, PII/files/sessions removed, idempotent rerun). The account page has E2E coverage for request/cancel; execution is covered at the integration level.
- [x] ARCO inbox records requests, due dates, and responses; audit rows written. — `privacy_requests` + `/admin/arco` + `/api/v1/account/privacy-requests` ship with the state machine, 20+15 business-day anchors, legal holds, capability gating, and audit rows. Verified email change and staff-mediated order/booking corrections ship (`/admin/arco/[id]/rectify`; open records only; no financial/line-item rewrites) with approved response templates at `/admin/arco/templates`.
- [x] Retention table documented and enforced by scheduled jobs with dry-run evidence. — Policy table + daily `retention.purge` job + CLI + dry-run/enforce gate ship. Integration coverage proves dry-run counts without mutation, enforcement deletes/anonymizes, held rows survive, and reruns are idempotent. Audit rows are skipped unless `RETENTION_AUDIT_PURGE=1` and the run uses an elevated maintenance credential. Enforcement remains an owner-gated switch (`RETENTION_MODE=dry_run`); the dry-run evidence is recorded under Evidence.
- [x] Privacy notice links to the export/deletion UI once ISS-126 lands. — The privacy page renders an application-level rights section linking to `/account?tab=security` and the legal `arcoEmail`; the append-only notice body remains an owner/legal review (ADR-043).

## Verification level

Integration (real DB) + E2E (account portal + admin ARCO).

## Evidence (2026-12-09)

- Unit: `npx vitest run tests/unit/privacy-*`
- Integration: `npx vitest run tests/integration/privacy-* tests/integration/account-export.test.ts`
- E2E: `npx playwright test tests/e2e/privacy-rights.spec.ts tests/e2e/admin-arco.spec.ts` — CI run: https://github.com/jtanori/com/actions/runs/48386267394 (Gate 6 passed)
- Full CI: the same run passed typecheck, lint, unit, live integration, production build, Playwright, migration drift/phase/rehearsal, gitleaks, and the dependency audit.
- Migration: schema drift + migration phase/rehearsal gates green (`drizzle/0017_privacy_rectification.sql`).
- Retention dry-run: `reports/ISS-163-RETENTION-DRY-RUN-2026-12-09.json` (disposable migrated PostgreSQL; sessions/jobs/contact_messages/orders/audit due, applied 0) from `npx tsx scripts/privacy-retention.ts --dry-run --json`.
- Owner retention sign-off: not yet recorded; `RETENTION_MODE` remains `dry_run`. This is the only open operational gate.

## Tracker

ADR-037 retired `sync-issue-plans.ts`; the GitHub issue body is the system of record. This file is scratch and may be archived when the issue closes. After the CI evidence is attached:

```bash
gh issue edit 84 --body-file docs/planning/issues/ISS-163-data-subject-rights-export-deletion-rectification-retention.md
gh issue comment 84 --body "Evidence: <CI run URL>; retention dry-run: <report>; owner sign-off: <name/date>"
gh issue close 84 --reason completed
```
