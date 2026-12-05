# ISS-167: Contact inbox persistence (ISS-127 Phase C, pre-audit batch)

- **Issue**: ISS-167
- **Status**: Ready (batch plan in `docs/planning/BATCH-EXECUTION.md` §3)
- **Epic**: `EPIC-012`
- **Priority**: P1 — `commerce`, `trust` (canonical F-S01/F-S02)
- **Subsystem**: new `contact_messages` migration, `src/modules/contact/service.ts`, `src/app/actions/contact.ts`, `/admin/contact`, tests
- **GitHub**: — (not yet created; run `gh issue create` then paste the number here)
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

- [ ] A transport failure is visible to the user and the message is still stored.
- [ ] `From` is the store address; `Reply-To` is the customer.
- [ ] Honeypot + rate limit covered by unit tests; spam cannot reach the admin list.
- [ ] `/admin/contact` capability-gated with status transitions.
- [ ] e2e asserts the real error path renders.

## Verification level

Integration (real DB) + E2E

## Tracker

1. Create the GitHub issue, paste the number into the `GitHub` field.
2. `npx tsx scripts/sync-issue-plans.ts ISS-167 --dry-run` → review.
3. `--apply` → the spec becomes the issue body.

<!-- synced-by: sync-issue-plans -->
