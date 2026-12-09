# ADR-043: Data-subject rights, deletion, and retention

- **Status**: Accepted (2026-12-09) — ARCO foundation/inbox, account-deletion lifecycle, verified email, staff-mediated corrections, response templates, and retention jobs are implemented. Retention enforcement (`RETENTION_MODE=enforce`) and audit purging (`RETENTION_AUDIT_PURGE=1` with an elevated maintenance credential) remain owner-gated operational switches.
- **Issues**: #84 / ISS-163
- **Related**: ADR-023 (security and privacy), ADR-029 (migration workflow), ADR-030 (documentation synchronization), ADR-037 (GitHub is the system of record)

## Context

ISS-163 is the LFPDPPP ARCO work: access, rectification, cancellation, and
opposition. The first slice shipped in PR #168: `GET /api/v1/account/export`
returns the signed-in subject's account-linked bundle. Everything else is still
missing: no deletion flow, no rectification workflow, no ARCO inbox, and no
retention schedule or purge jobs.

Three facts constrain the design:

1. `users` has no email-verification column, and registration signs the user in
   immediately. Matching newsletter rows or historical guest orders by email is
   therefore not proof that the account holder controls that address.
2. `orders.user_id` is nullable for historical orders; new web orders set it
   (ISS-180). Guest purchases are not account data.
3. Legal documents and packs are append-only and owner-edited. The MX pack is
   still version 1 with TODO placeholders, so changing the notice body is a
   legal-review action, not a code change.

## Decision

### 1. The request row is the record of truth

`privacy_requests` stores the type, channel, subject email, details, lifecycle
status, computed deadlines, response summary, and handler. Every transition
writes an `admin_audit_log` row containing only ids, status, and assignment —
never the request body or the subject email.

State machine:

```
received       -> in_review
in_review      -> awaiting_subject | resolved
awaiting_subject -> in_review | resolved
active state   -> rejected | cancelled
```

`resolved`, `rejected`, and `cancelled` are terminal. Resolving or rejecting
requires a response summary; closing a statutory request without a record of
the answer is not a valid state.

Deadlines are **20 business days to respond, then 15 business days to execute**
(Mon–Fri, UTC arithmetic). Phase 1 does not ship a deadline-extension action:
an operator records the holiday reason in the request note and escalates. A
dedicated audited extension is a retention-phase follow-up; direct table edits
are not an approved procedure.

### 2. Identity proof is explicit

- Authenticated account requests are keyed by the session user id.
- Offline/email requests are recorded by staff with `user_id = NULL`; the
  subject email is an identity reference until the operator verifies it.
- No endpoint accepts a target-user id for private data. Account export and
  request listing are scoped by the session.
- Email ownership is not assumed. A verified-email flow is a prerequisite for
  newsletter matching and self-serve email changes.

### 3. Cancellation is an account deletion lifecycle

- Self-service deletion is limited to the `customer` role. Staff accounts are
  handled by an owner-approved request so a collaborator cannot delete
  themselves out of operational history.
- Requesting deletion requires password re-authentication (and TOTP when
  enabled) plus a typed confirmation.
- A 30-day grace period follows, with a visible banner and a cancel action.
- Deletion is **blocked** while an order is `pending_payment`, `paid`,
  `processing`, or `shipped`, or while a booking is `pending`/`confirmed` in the
  future. The account is not deleted mid-fulfilment.
- Execution keeps the `users` row as a pseudonym so orders, bookings, audit
  references, and financial records stay referentially intact.

Anonymization map (implemented in the deletion phase):

| Table                    | Action                                                                                                                                                                                                                                |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `users`                  | email → `deleted+<uuid>@invalid`; null `password_hash`/`mfa_secret`; `mfa_enabled=false`; `is_active=false`                                                                                                                           |
| `sessions`               | delete all rows for the user                                                                                                                                                                                                          |
| `orders`                 | null `guest_email`; remove PII keys from `metadata`; keep totals and line snapshots                                                                                                                                                   |
| `order_addresses`        | replace name/address fields with non-identifying placeholders (columns are NOT NULL; the snapshot row and its relationship to the order remain, so the product contract's "snapshot exists" invariant holds while the PII is removed) |
| `payments`               | keep provider/status/amount/currency; clear `payload`                                                                                                                                                                                 |
| `bookings`               | null `customer_name`, `customer_email`, `customer_notes`, `collaborator_notes`, meeting URLs; keep schedule and status                                                                                                                |
| `deliverables`           | delete the stored file, detach `user_id`, replace metadata with `{ anonymized: true }`                                                                                                                                                |
| `newsletter_subscribers` | mark `unsubscribed` when the account email matches; retain the row as the suppression record                                                                                                                                          |
| `admin_audit_log`        | keep the event; never store request bodies or PII in new rows                                                                                                                                                                         |

Financial totals, order numbers, line-item snapshots, and payment amounts
survive. Direct identifiers do not.

### 4. Rectification has two lanes

- **Account email**: self-serve only after verifying the new address; revoke
  all sessions and audit the change. Implemented in Phase 3 with a single-use
  hashed token sent to the new address.
- **Order/booking contact data**: corrected by staff on open records with an
  ARCO reference and audit. Paid/fulfilled financial snapshots and line items
  are immutable; the request records the correction instead of rewriting
  history.

The staff lane is implemented in `applyContactRectification` and the
`/admin/arco/[id]/rectify` form. It allows the guest email of an order with
`user_id IS NULL`, one shipping/billing address, or a booking's name/email on
open records only (`pending_payment|paid|processing|shipped`; bookings
`pending|confirmed`). `privacy_requests` stores the target id and changed field
keys; two audit rows carry ids and field names only.

There is no name/phone profile in this schema, so the earlier note that ISS-144
would cover those fields does not apply. That is an explicit acceptance-criteria
amendment, not a hidden scope cut.

### 5. Retention is documented and gated

| Data                                                   | Retention                         | Action                                                                  |
| ------------------------------------------------------ | --------------------------------- | ----------------------------------------------------------------------- |
| `sessions`                                             | 30 days after expiry              | delete                                                                  |
| `rate_limit_buckets`                                   | window expiry                     | delete                                                                  |
| `jobs`                                                 | 90 days after terminal state      | delete                                                                  |
| `admin_audit_log`                                      | 2 years                           | delete unless held; only with `RETENTION_AUDIT_PURGE=1` + elevated role |
| `privacy_requests`                                     | 5 years after closure             | delete/anonymize                                                        |
| `orders`, `payments`, `order_items`, `order_addresses` | 5 years fiscal                    | anonymize PII; keep financial aggregates                                |
| `bookings`                                             | 2 years after end                 | anonymize PII                                                           |
| `deliverables`                                         | file 2 years; metadata with order | delete file; keep metadata                                              |
| `contact_messages`                                     | 2 years                           | delete/anonymize                                                        |
| `newsletter_subscribers`                               | until unsubscribe                 | keep suppression row                                                    |

Retention runs through the existing durable job queue (`maintenance` queue) and
the `scripts/privacy-retention.ts` CLI with `RETENTION_MODE=dry_run|enforce`.
**Dry-run is the default.** Enforcement requires an explicit environment value,
owner sign-off, and recorded dry-run evidence. Every run loads active holds for
the enforced entity types (orders, bookings, deliverables, privacy and
account-deletion requests, contact messages, sessions, and audit rows) and skips
them; the skipped count is recorded in the run result. Jobs, rate-limit buckets,
webhook events, and email tokens are not hold-checked. The inbox hold control and
a serialization guarantee between hold placement and an active run are not
shipped; enforcement remains off until they are. Audit rows are append-only
by trigger, so a runtime role that is
not an elevated maintenance role reports the audit purge as skipped instead of
silently claiming it happened. The daily job never purges audit rows; a separate
operator run sets `RETENTION_AUDIT_PURGE=1` **and** passes `--purge-audit`, uses
the direct `DATABASE_URL_UNPOOLED` credential, and must authenticate as a
superuser (or table owner) for the trigger exception. Otherwise the audit table
is reported as skipped. Audit holds use the `admin_audit_log:<row id>` key and
are loaded like every other entity hold.

### 5a. In-flight work during deletion

The executor deactivates the account in the preparation transaction, so new
authenticated checkout/booking work fails. `orderService.checkout` re-checks
`users.is_active` under a share lock, and the final transaction re-checks the
role and every order/booking again; a late role change or open commerce moves
the request to `blocked` and reactivates the account. AI deliverable generation
re-checks `is_active` before publishing and removes the uploaded object if the
account is gone. Residual: `processed_webhook_events.payload` can still contain
provider customer data and is not rewritten by the deletion executor; the
retention phase must purge/redact it. Deliverable file removal happens before
the terminal transaction; a late blocker can therefore block a request after its
files were removed, which is visible in the request state and audited.

### 6. Export scope

- Account-linked data is complete for the signed-in subject.
- Newsletter state is included only after email verification (Phase 3).
- Historical guest orders (`user_id IS NULL`) are not account data. They are
  fulfilled through an ARCO request with identity proof, or a future verified
  claim flow. The AC-1 “404 for others” wording is replaced by “no target-user
  parameter; unauthenticated is 401 and cross-subject reads are impossible.”

### 7. Privacy notice linkage

The privacy page gets an application-level “Your privacy rights” section that
links to export, deletion, and the ARCO route. This does not require editing the
append-only legal document. A pack v2 body change remains a legal-review task.

## Consequences

- The ARCO inbox is operational before destructive flows, which gives staff a
  place to record and triage requests during the rest of the rollout.
- Deletion is deliberately conservative: it can refuse while commerce is open,
  and it preserves a pseudonymous user row instead of cascading deletes.
- Retention enforcement stays off until the owner accepts the table and a
  dry-run is recorded. That is a visible limitation, not a silent default.
- Newsletter suppression keeps the address until opt-out. A hashed suppression
  record is a possible future hardening; it is not required to honor the
  opt-out and would complicate the existing admin list and CSV export.
- Live email delivery remains blocked without a provider key. Verification and
  ARCO mail evidence must be labelled as transport-stubbed until then.

## Alternatives considered

1. **Hard-delete the user row.** Rejected: orders/bookings detach to NULL and
   financial/audit references lose the pseudonymous link; cascading deletions
   are harder to prove safe.
2. **Match newsletter/guest orders by email without verification.** Rejected:
   an attacker could register a victim's address and read their subscription or
   order state.
3. **Enforce retention immediately.** Rejected: irreversible deletion of audit
   and financial history without a dry-run or owner sign-off.
4. **Put the deletion schedule in an ARCO request row.** Rejected: the ARCO
   inbox is a statutory intake/response record; the account deletion lifecycle
   has its own executor, cancellation, and blocking rules.
