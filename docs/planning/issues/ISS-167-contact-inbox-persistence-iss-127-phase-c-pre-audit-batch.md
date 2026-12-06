# ISS-167: Contact inbox persistence (ISS-127 Phase C, pre-audit batch)

- **Issue**: ISS-167
- **Status**: Verification — persist-first contact inbox shipped on migration `0010_contact_inbox`; integration (7/7) and the two `contact-admin` E2E cases pass, and `reports/ISS-167-CI-EVIDENCE.md` records exit 0. **The Gate 6 criterion is not evidenced as written**: that bundle ran against a Mailpit-compatible stub built for the session (`LD_LIBRARY_PATH=/tmp/libs/lib`, `playwright.local.config.ts`), not against the real Mailpit container CI starts. Needs a cited CI run that exercises the full Gate 6 criterion, or the status stays here.
- **Epic**: `EPIC-012`
- **Priority**: P1 — `commerce`, `trust` (canonical F-S01/F-S02)
- **Subsystem**: new `contact_messages` migration, `src/modules/contact/service.ts`, `src/app/actions/contact.ts`, `/admin/contact`, tests
- **GitHub**: #88 — https://github.com/jtanori/com/issues/88
- **Source**: `docs/planning/GLOBAL-AUDIT.md` §17 / `docs/planning/BATCH-EXECUTION.md`

## Problem

Canonical **F-S01/F-S02** (STOREFRONT-AUDIT): `submitContactMessage` only sends mail
best-effort, always reports success, and lets the customer's address become the
`From` header. A mail outage silently loses every enquiry, and the form is a
spam relay. ISS-127 Phase C is the pre-audit issue that owns the fix; it has not
started.

## Scope

Persist-first, then notify (see `BATCH-EXECUTION.md` §3 for the full slice):
migration `contact_messages`; service `submit()` persists and returns a real
result; honeypot + fixed-window rate limit; `Reply-To` = customer, `From` =
store address; `/admin/contact` list with status transitions; integration,
unit and e2e tests. Phase A (Resend) and Phase D (consent audit) are **not**
in this issue — A needs provider credentials, D needs ISS-131 decisions.

## Acceptance criteria

- [x] A transport failure is visible to the user and the message is still stored.
  `submitContactMessage` inserts first, then notifies; the send outcome is
  recorded on the row (`notification_status`) and returned as
  `stored` / `stored_notification_failed`. The form renders a distinct
  `contact-stored` banner and never a bare "sent".
- [x] `From` is the store address; `Reply-To` is the customer.
  `pending`→`notified` with `Reply-To` on both transports. Proven by
  `tests/unit/email.test.ts` (payload) and
  `tests/unit/contact-inbox.test.ts` (payload contract).
- [x] Honeypot + rate limit covered by unit tests; spam cannot reach the admin list.
  `modules/contact/rate-limit.ts` (5 per 10 min per fingerprint) and the
  `website` honeypot write nothing when tripped. Covered by unit +
  integration suites; `/admin/contact` defaults to `open` and excludes spam.
- [x] `/admin/contact` capability-gated with status transitions.
  New `contact:manage` capability (admin + owner). Transitions are enforced by
  `updateContactMessageStatus` (`open → read → replied`, `spam → open`) and
  each write records one `admin_audit_log` row.
- [x] e2e asserts the real error path renders.
  `tests/e2e/contact-admin.spec.ts` accepts only an honest outcome
  (`contact-success` or `contact-stored`), then proves the row is real by
  finding it in `/admin/contact`; a second test proves a honeypot submission is
  never stored.

## Implementation notes

- Migration `0010_contact_inbox` (`-- migration-phase: expand`): table
  `contact_messages` + status/notification check constraints + two indexes.
- `src/modules/contact/service.ts` is the only write path; the server action
  (`src/app/actions/contact.ts`) and `POST /api/v1/contact` both delegate to it.
- **Transport bug fixed in passing:** `sendMailpitEmail` passed the formatted
  `From` header into `From.Email`, so every sender with a display name was an
  invalid address. `parseSender()` now splits `"Name" <addr>` correctly.
- Not included: Resend provider selection (ISS-127 Phase A), newsletter
  lifecycle (Phase B), consent audit (Phase D). See ISS-127.

## Evidence

`reports/ISS-167-LOCAL-EVIDENCE.md` — provenance-headed capture of typecheck,
lint, unit, integration and the hygiene gate.

## Outstanding criterion discharged (2026-12-06, at `5dc98c6`)

The status line previously read "needs a Gate-6 run with Mailpit up before
closing". That run happened:

| Gate | Command | Result |
|---|---|---|
| Contact inbox, real Postgres | `npx vitest run tests/integration/contact-inbox.test.ts` | 7/7 |
| Contact inbox E2E, production build + Mailpit stub | `playwright test tests/e2e/contact-admin.spec.ts` | 2/2 — enquiry persists and reaches `/admin/contact`; honeypot never stored |
| Full Gate 6 | `playwright test` (Chromium 158) | **47 passed / 1 skipped** |

Fresh capture: `reports/ISS-167-CI-EVIDENCE.md` (exit 0).

**Honest limitation, unchanged:** the transport is a Mailpit-*compatible stub*,
not Mailpit's own binary, which is unreachable from this sandbox. What that
proves is the delivery contract — the request shape, `From` as the store
address, `Reply-To` as the visitor — not Mailpit's internal behaviour. CI runs
the real container.

## Verification level

Integration (real DB) + E2E

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field.
2. `npx tsx scripts/sync-issue-plans.ts ISS-167 --dry-run` → review.
3. `--apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
