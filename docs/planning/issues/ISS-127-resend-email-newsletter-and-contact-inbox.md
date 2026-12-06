# ISS-127: Resend production email, newsletter lifecycle, contact inbox, and consent audit

- **Issue**: ISS-127
- **Status**: Partially implemented — Phase C shipped as **ISS-167** (migration `0010`); Phase A and Phase B remain genuinely unstarted. See the 2026-12-06 re-baseline addendum at the end of this spec.
- **Epic**: `EPIC-012`
- **Priority**: P1 (High) — `email`, `communications`, `compliance`, `admin`
- **Subsystem**: `src/modules/email/*`, `src/modules/marketing/*`,
  `src/modules/contact/*`, `src/app/actions/{newsletter,contact}.ts`,
  `src/app/api/v1/{contact,newsletter}`, `src/app/[locale]/admin/contact/*`,
  `src/infrastructure/db/schema.ts`, `scripts/check-env-contract.ts`
- **GitHub**: #54 — https://github.com/jtanori/com/issues/54
- **Depends on**: ISS-125 (legal versions), ISS-126 (orders consent columns)
- **Blocks**: none (final EPIC-012 child)

## Problem & audit evidence

Communications are functional but not production-complete.

| Evidence                                      | Current behavior                                                                          | Consequence                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `src/modules/email/service.ts:11-20`          | Resend only when `NODE_ENV=production` **and** `RESEND_API_KEY` is set; otherwise Mailpit | A production deployment with a missing key silently sends to Mailpit/HTTP instead of failing closed.     |
| `.env.example:15`                             | `EMAIL_PROVIDER=smtp`                                                                     | The variable is documented but never read; the real selection is implicit.                               |
| `src/modules/email/types.ts`                  | `SendEmailOptions` has no `replyTo`                                                       | Contact notifications cannot set a customer `Reply-To`.                                                  |
| `src/modules/contact/service.ts`              | Validates and emails `storeConfig.brand.email`                                            | No persistence, no admin inbox, no consent, no honeypot, no rate limit; a mail outage loses the request. |
| `src/app/actions/contact.ts`                  | Swallows all errors and returns success                                                   | The user is told the request was accepted even when nothing was stored or sent.                          |
| `src/modules/marketing/newsletter-service.ts` | Upserts email/source only                                                                 | No status, consent version, subscribed/unsubscribed timestamps, or unsubscribe.                          |
| `src/infrastructure/db/schema.ts:563`         | `newsletter_subscribers` has no lifecycle columns                                         | Cannot honor opt-out or prove consent.                                                                   |
| No `contact_messages` table                   | Contact requests exist only in email                                                      | No persistent record, search, assignment, reply, audit, or export.                                       |
| No shared rate limit                          | Contact/newsletter can be abused                                                          | Spam and mailbox flooding.                                                                               |
| `scripts/check-env-contract.ts:225-239`       | Requires `SMTP_HOST` and rejects localhost                                                | Stale: the app uses Mailpit HTTP locally and Resend in production.                                       |
| No unsubscribe route                          | No way to opt out                                                                         | Non-compliant marketing lifecycle and no audit.                                                          |

## Scope

This issue is intentionally phased. Phase A and B are one reviewable slice; Phase C may
be split into `ISS-128` if it grows beyond a reviewable PR. Do not weaken the acceptance
criteria to keep it in one PR.

### Phase A — Resend production email

1. `EMAIL_PROVIDER=resend|mailpit`:
   - default `resend` when `NODE_ENV=production`,
   - default `mailpit` otherwise,
   - accept `smtp` as a legacy alias for `mailpit` with a deprecation warning in docs.
2. Required variables:
   - `RESEND_API_KEY` — production key,
   - `EMAIL_FROM` — verified sender,
   - `EMAIL_REPLY_TO` — optional default reply-to,
   - `MAILPIT_URL` — default `http://localhost:8026`,
   - `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION` — explicit staging escape hatch only,
   - `CONTACT_EMAIL` — contact notification recipient.
3. `EmailService.send()`:
   - resolves the provider explicitly,
   - `resend` fails closed when the key is missing (throw; no silent Mailpit fallback),
   - `mailpit` is rejected in production unless the override is true,
   - never logs the recipient or message body at info level.
4. Add `replyTo` to `SendEmailOptions`; pass it to Resend as `reply_to` and to Mailpit
   as `ReplyTo`.
5. Keep existing call sites (`sendOrderConfirmation`, booking emails, contact) working.
6. Do **not** add:
   - a Postmark adapter,
   - a provider interface/contract,
   - a console provider,
   - `List-Unsubscribe` / `List-Unsubscribe-Post` headers.
7. Release audit:
   - production must use `resend`,
   - `RESEND_API_KEY` and `EMAIL_FROM` must be present,
   - `CONTACT_EMAIL` must be present,
   - Mailpit in production is a BLOCK unless the override is set,
   - remove the stale `SMTP_HOST` requirement; keep `SMTP_*` documented only if a real
     SMTP transport is added later.

### Phase B — Newsletter lifecycle

1. Extend `newsletter_subscribers`:
   - `status` (`subscribed | unsubscribed`, default `subscribed`),
   - `consent_version` varchar,
   - `subscribed_at` timestamptz,
   - `unsubscribed_at` timestamptz,
   - keep `source` and `created_at`/`updated_at`.
2. Backfill migration (expand phase):
   - existing rows → `subscribed`, `subscribed_at = created_at`,
     `consent_version = 'legacy'`,
   - do not delete or rewrite emails.
3. Subscribe:
   - explicit consent checkbox + linked privacy notice,
   - server validates consent; a missing consent is rejected,
   - idempotent upsert; re-subscribe clears `unsubscribed_at` and updates
     `consent_version`/`subscribed_at`,
   - honeypot stays,
   - rate limit by IP and normalized email.
4. Unsubscribe:
   - stateless token: payload is `normalized_email|consent_version|issued_at` (unix
     seconds), `token = base64url(payload) + "." + base64url(HMAC-SHA256(payload,
     UNSUBSCRIBE_SECRET))`; signature comparison uses `timingSafeEqual`,
   - `issued_at` must be within the max token age (code constant, 180 days); older
     tokens are expired and rejected,
   - `UNSUBSCRIBE_SECRET` required in production/live; missing secret fails closed,
   - `/[locale]/unsubscribe?token=...`:
     - `GET` shows a confirmation page and never mutates,
     - `POST` performs an idempotent unsubscribe and returns 200/202,
   - token tamper and expiry are rejected,
   - re-subscribe is allowed with explicit consent.
5. Welcome/confirmation email:
   - includes a visible signed unsubscribe link in the body/footer,
   - no `List-Unsubscribe` headers.
6. Admin:
   - newsletter list shows status and timestamps,
   - CSV export includes `status`, `consent_version`, `subscribed_at`,
     `unsubscribed_at`,
   - filter by status.
7. Rate limit:
   - add `rate_limit_buckets` (key, window_start, count, expires_at) with a unique
     `(key, window_start)` constraint,
   - shared fixed-window limiter used by newsletter and contact.
8. Single opt-in with explicit consent + audit in v1; double opt-in is a later decision.

### Phase C — Contact inbox

1. Tables:
   - `contact_messages`:
     `id`, `name`, `email`, `subject`, `order_number`, `message`,
     `status` (`new | read | archived | spam`), `assigned_to_user_id`,
     `consent_version`, `privacy_accepted_at`, `notification_sent_at`,
     `acknowledgment_sent_at`, `first_replied_at`, `closed_at`, `created_at`,
     `updated_at`.
   - `contact_message_replies`:
     `id`, `message_id`, `author_user_id`, `body`, `is_internal_note`, `sent_at`,
     `provider_message_id`.
   - `contact_message_tags`: `message_id`, `tag` (unique pair).
   - `rate_limit_buckets`: shared with Phase B.
2. Submission flow:
   - Zod validate → honeypot → rate limit → **persist first** → notify
     `CONTACT_EMAIL` with `Reply-To` set to the customer → send customer
     acknowledgment (configurable, default on) → stamp
     `notification_sent_at`/`acknowledgment_sent_at`.
   - A mail failure must not lose the persisted request; admin can retry.
   - Do not return success when persistence fails.
   - No PII in logs.
3. Admin `/[locale]/admin/contact` (admin + owner; owner included via `isStaff`):
   - list newest-first with unread count,
   - status workflow `new → read → archived`, plus `spam`,
   - search: name, email, subject, message, order number,
   - filters: status, date range, tag, assignee; sort newest/oldest,
   - detail view with full message, consent version, timestamps,
   - reply by email (logs the reply, sends via the email service, sets
     `first_replied_at`),
   - internal notes (never emailed),
   - tags/labels (`order`, `return`, `privacy`, `spam`, custom),
   - assignment to an admin/owner,
   - bulk actions: mark read, archive, spam, delete,
   - audit trail for status/reply/assignment/tag changes,
   - CSV export of the filtered list,
   - delete with confirmation; retention policy documented (hard delete now, retention
     automation later).
4. Consent:
   - contact form requires privacy notice acceptance,
   - store `consent_version` and `privacy_accepted_at`,
   - server-side validation; no client-only trust.
5. Existing `POST /api/v1/contact` and the storefront server action share the same
   service and persistence path.

### Phase D — Consent audit completion

1. Newsletter and contact use `CURRENT_LEGAL_VERSIONS` from ISS-125; no hard-coded
   version strings.
2. Orders already store privacy/terms versions and accepted-at (ISS-126). This issue
   adds the contact/newsletter equivalents.
3. Admin CSV/DB views expose consent versions for audit; do not expose them publicly.

## Basic helpdesk tool set (v1)

Modeled on common shared-inbox/helpdesk behavior:

| Capability                                | v1                                    |
| ----------------------------------------- | ------------------------------------- |
| Unified inbox, newest-first, unread count | Yes                                   |
| Status workflow + spam                    | Yes                                   |
| Search and filters                        | Yes                                   |
| Detail view with consent/version          | Yes                                   |
| Reply by email + log                      | Yes                                   |
| Internal notes                            | Yes                                   |
| Tags/labels                               | Yes                                   |
| Assignment                                | Yes                                   |
| Bulk actions                              | Yes                                   |
| Audit trail                               | Yes                                   |
| CSV export                                | Yes                                   |
| Delete/retention                          | Yes (hard delete + documented policy) |
| Canned responses                          | Later                                 |
| SLA/first-response metrics                | Later                                 |
| Attachments                               | Later (contact form has none)         |
| Keyboard shortcuts                        | Later                                 |

## Out of scope

- Postmark or any additional email provider; provider abstraction; console provider.
- `List-Unsubscribe` headers (visible link only).
- Double opt-in (revisit after production).
- Inbound email parsing (replies to the contact address do not create threads in v1;
  admin replies are logged in-app).
- Attachments, canned responses, SLA metrics, keyboard shortcuts.
- Marketing broadcast/campaign tooling; this is transactional + newsletter lifecycle.
- CFDI/SAT.

## Expected behavior

- Production uses Resend; a missing key fails closed instead of silently using Mailpit.
- Mailpit remains the local/CI transport.
- Newsletter subscribers have a status and consent trail; unsubscribe works and is
  idempotent.
- Every contact request is persisted before email, notifies `CONTACT_EMAIL` with a
  customer `Reply-To`, and is visible in the admin inbox.
- Admin can reply, note, tag, assign, bulk-act, export, and delete with an audit trail.
- Contact/newsletter submissions are rate-limited and require consent.

## Acceptance criteria

- [ ] **COM-AC-01**: Provider selection matrix: production defaults to `resend`; local/CI
      defaults to `mailpit`; `smtp` is a documented alias; an explicit `resend` without
      `RESEND_API_KEY` throws; Mailpit in production is blocked unless
      `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true`. Unit test.
- [ ] **COM-AC-02**: `replyTo` is included in Resend and Mailpit payloads. Unit test for
      both adapters; Mailpit integration proves delivery.
- [ ] **COM-AC-03**: `.env.example`, `check-env-contract.ts`, and `release-audit.sh`
      agree on `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`,
      `CONTACT_EMAIL`, `MAILPIT_URL`; stale `SMTP_HOST` production blocking is removed.
- [ ] **COM-AC-04**: `newsletter_subscribers` has status/consent/timestamps; existing
      rows backfill to `subscribed`/`legacy`; migration is additive and reversible by
      code rollback.
- [ ] **COM-AC-05**: Subscribe requires explicit consent; duplicate subscribe is
      idempotent; re-subscribe clears `unsubscribed_at`; honeypot and rate limit work.
- [ ] **COM-AC-06**: Unsubscribe token is HMAC-SHA256 over email + consent version +
      issue timestamp; tampered tokens are rejected via `timingSafeEqual`; tokens older
      than the max-age constant are rejected as expired; GET does not mutate; POST is
      idempotent; `UNSUBSCRIBE_SECRET` is required in production/live. Integration test.
- [ ] **COM-AC-07**: Newsletter admin list/CSV include status, consent version,
      subscribed/unsubscribed timestamps; status filter works.
- [ ] **COM-AC-08**: Contact submission persists before email; a simulated mail failure
      leaves the row and allows retry; notification goes to `CONTACT_EMAIL` with the
      customer `Reply-To`; customer acknowledgment is sent or explicitly disabled.
- [ ] **COM-AC-09**: Admin contact inbox supports list/unread, status, search, filters,
      detail, reply, internal notes, tags, assignment, bulk actions, audit, CSV, delete;
      admin-only (`isStaff`), with collaborator/customer rejected server-side.
- [ ] **COM-AC-10**: Internal notes are never emailed; replies are logged with
      `provider_message_id` when available.
- [ ] **COM-AC-11**: Contact and newsletter store `consent_version` and acceptance
      timestamps from `CURRENT_LEGAL_VERSIONS`; missing consent is rejected server-side.
- [ ] **COM-AC-12**: Contact/newsletter rate limits use the shared DB-backed
      `rate_limit_buckets` table and work across instances.
- [ ] **COM-AC-13**: No PII (email, message body) is logged; the contact form does not
      return success when persistence fails.
- [ ] **COM-AC-14**: No Postmark/provider-contract/console/List-Unsubscribe header code
      is introduced; a repo grep proves it.
- [ ] **COM-AC-15**: ADR-030 Doc-Touch Matrix files are updated; the email/newsletter/
      contact runbooks are complete.

## Security considerations

- Email provider keys and `UNSUBSCRIBE_SECRET` are server-only; never expose them.
- Do not trust `role` or admin flags from the client; contact admin routes resolve the
  actor from the session/DB.
- Validate and length-limit every contact field; escape HTML in notification templates.
- Do not log emails, message bodies, tokens, or provider payloads.
- Rate-limit by IP and normalized email; return a generic success to bots for the
  honeypot path.
- Contact messages may contain personal data; admin access is staff-only, CSV export is
  audited, and delete is confirmed.
- Unsubscribe tokens must not be guessable; use HMAC-SHA256 + `timingSafeEqual` and a
  server-side secret.
- Do not add `List-Unsubscribe` headers in this scope; the visible link is the contract.

## Test requirements

- Unit:
  - provider selection and fail-closed behavior,
  - `replyTo` payload mapping,
  - unsubscribe token sign/verify/tamper/expiry,
  - rate-limit window math,
  - contact validation/honeypot,
  - CSV columns.
- Integration (real PostgreSQL + Mailpit):
  - newsletter subscribe/re-subscribe/unsubscribe idempotency,
  - contact persistence + notification + acknowledgment + retry,
  - admin contact actions and audit,
  - rate-limit behavior across requests,
  - consent columns.
- Operational:
  - Resend smoke only with a real key; otherwise record BLOCKED, never mock as proof.
- E2E:
  - contact form submission appears in admin inbox,
  - newsletter unsubscribe link flow,
  - admin reply/internal note.
- CI: `bash scripts/verify.sh`; release audit fixture.

## Verification

```bash
npx vitest run tests/unit/email-provider.test.ts tests/unit/unsubscribe-token.test.ts
npx vitest run tests/integration/newsletter-lifecycle.test.ts \
  tests/integration/contact-inbox.test.ts tests/integration/contact-rate-limit.test.ts
npx playwright test tests/e2e/contact-inbox.spec.ts tests/e2e/newsletter-unsubscribe.spec.ts
RELEASE_AUDIT_SKIP_VERIFY=1 bash scripts/release-audit.sh
bash scripts/verify.sh
```

## Required evidence

- Provider matrix output and a Mailpit integration message showing `ReplyTo`.
- Newsletter row before/after subscribe/unsubscribe/re-subscribe (status/timestamps).
- Contact row after a forced mail failure, then a successful retry.
- Admin inbox traces: reply, internal note, tag, assignment, bulk action, CSV, delete.
- Audit rows for contact actions.
- Consent columns on orders/newsletter/contact.
- Repo grep showing no Postmark/List-Unsubscribe/console provider.
- CI run URL with all six gates green.
- Real Resend smoke: record command/result if a key is available; otherwise BLOCKED.

## Documentation updates (ADR-030)

| File                                                  | Change                                                       |
| ----------------------------------------------------- | ------------------------------------------------------------ |
| `docs/guides/EMAIL-PROVIDERS.md`                      | new guide: Resend/Mailpit selection, fail-closed, env        |
| `docs/domains/communications.md`                      | new domain doc: email, newsletter, contact inbox, consent    |
| `README.md`                                           | email/newsletter/contact env and operations                  |
| `.env.example`                                        | Resend, reply-to, Mailpit, contact, unsubscribe, rate limits |
| `docs/architecture/INTEGRATIONS.md`                   | email provider row; remove stale SendGrid/Postmark wording   |
| `docs/operations/OPERATIONS.md`                       | email/newsletter/contact runbooks, retry, retention          |
| `docs/security/SECURITY.md`                           | contact PII, rate limits, unsubscribe secret                 |
| `docs/specs/PAGES_SPEC.md`                            | unsubscribe page, contact consent                            |
| `docs/specs/ADMIN_SPEC.md`                            | contact inbox                                                |
| `docs/domains/booking.md`, `docs/domains/payments.md` | email adapter selection note                                 |
| `docs/planning/EPICS.md`                              | EPIC-012 child status                                        |

## Execution isolation (ISS-112)

Use a dedicated worktree/branch off `main`. This issue touches `schema.ts` and
`drizzle/`; coordinate migration numbering with ISS-125/126. Serialize `verify.sh` and
any dev server if another agent is running.

## Completion checklist

- [ ] Phase A email provider implemented and tested
- [ ] Phase B newsletter lifecycle/unsubscribe implemented and tested
- [ ] Phase C contact inbox implemented and tested
- [ ] Phase D consent audit completed
- [ ] Release audit env contract updated
- [ ] ADR-030 Doc-Touch Matrix files updated
- [ ] `bash scripts/verify.sh` green (or CI green with documented exception)
- [ ] Status moved to Verification, not Done, until evidence is attached

## Addendum — dependency relaxation (2026-12-04, owner-approved)

The header's dependency on ISS-126 is relaxed for scheduling only:

- Phases A–C may start once ISS-125 has merged: the only legal artifact they consume is
  `CURRENT_LEGAL_VERSIONS`, and the contact/newsletter consent columns store versions and
  timestamps, not the orders columns.
- Phase D (consent-audit completion against the orders consent columns) still requires
  ISS-126 merged; it is the final phase and may land as a follow-up commit on this issue's
  branch.
- Every acceptance criterion, in-phase ordering, and evidence requirement is unchanged.

## Addendum — re-baseline against `main@4f1e543` (2026-12-06)

Filed because the `Status: Ready (implementation not started)` line no longer
described the code. Each phase was re-checked against the tree, not the plan.

| Phase | Claim in this spec | Actual state at `4f1e543` | Verdict |
|---|---|---|---|
| A — Resend provider selection | "`EMAIL_PROVIDER=resend\|mailpit`, default `resend` in production, `resend` fails closed without a key, `replyTo` on `SendEmailOptions`, release-audit blocks Mailpit in production" | **Partial.** `SendEmailOptions.replyTo` now exists and is honoured by both transports (added by ISS-167). But there is **no** `EMAIL_PROVIDER` switch: `EmailService.send` chooses Resend only when `NODE_ENV=production && RESEND_API_KEY`, and silently falls back to Mailpit otherwise — the opposite of "fails closed". No `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION`, no `CONTACT_EMAIL` release-audit row. | **Not done** |
| B — Newsletter lifecycle | `status`, `consent_version`, `subscribed_at`, `unsubscribed_at`, unsubscribe tokens, double opt-in | **Not started.** `newsletter_subscribers` at `0005` has only `id/email/source/created_at/updated_at`, and `schema.ts` matches. Any `status` column seen in PR notes belongs to a later, unmerged plan. | **Not done** |
| C — Contact inbox | persist-first, real errors, honeypot, rate limit, `From`/`Reply-To`, `/admin/contact` | **Shipped** as ISS-167 → migration `0010_contact_inbox`, `modules/contact/*`, `/admin/contact`, `contact:manage` capability. Evidence: `reports/ISS-167-LOCAL-EVIDENCE.md`. | **Done (Verification)** |
| D — Consent audit completion | depends on ISS-131 decisions | Not started; still blocked on policy. | **Blocked** |

Consequence for the tracker: #54 must stay open, but its body should carry this
table so the next agent does not re-implement Phase C. The remaining work in
this issue is Phases A, B and D.
