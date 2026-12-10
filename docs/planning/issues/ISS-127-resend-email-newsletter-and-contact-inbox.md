# ISS-127: Resend production email, newsletter lifecycle, contact inbox, and consent audit

- **Issue**: ISS-127
- **Status**: Verification — narrowed scope implemented and merged in #177 (`24d9892`); code ACs are evidenced. Live Resend smoke and an operator configuration check remain BLOCKED. Full helpdesk is #175.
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

Historical baseline at issue creation (not current behavior): communications were functional but not production-complete.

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

Scope decision (2026-12-09): the owner selected the explicit scope split. The original full helpdesk requirements of AC-09/10 are preserved in [#175](https://github.com/jtanori/com/issues/175); this issue retains the persisted inbox core, status transitions, retry and confirmed delete. This is a formal narrowing, not a claim that the helpdesk shipped. #54 remains open until the amended criteria and evidence are satisfied.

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

### Phase C — Persist-first contact inbox (narrowed)

- Persist validated contact requests before notification, with consent, honeypot and shared rate limiting; notify `CONTACT_EMAIL` with customer Reply-To and send or explicitly disable acknowledgment.
- Staff-only list and counts, status filters and audited transitions using the existing `open | read | replied | spam` vocabulary; retry failed notification and confirmed hard delete, both audited.
- A send failure leaves the row intact; a persistence failure must not report success.
- Full helpdesk (search, date/tag/assignee filters, detail, reply, notes, tags, assignment, bulk, CSV, reply/tag tables, provider message ID and expanded authorization/E2E evidence) is deferred to [#175](https://github.com/jtanori/com/issues/175). That issue must reconcile status vocabulary with existing rows.

### Phase D — Consent audit completion

1. Newsletter and contact use `CURRENT_LEGAL_VERSIONS` from ISS-125; no hard-coded
   version strings.
2. Orders already store privacy/terms versions and accepted-at (ISS-126). This issue
   adds the contact/newsletter equivalents.
3. Admin CSV/DB views expose consent versions for audit; do not expose them publicly.

## Deferred helpdesk scope

The original AC-09/10 helpdesk requirements are tracked in [#175](https://github.com/jtanori/com/issues/175), including internal-note isolation and provider message IDs. They are not delivered by the inbox core.

## Out of scope

- Postmark or any additional email provider; provider abstraction; console provider.
- `List-Unsubscribe` headers (visible link only).
- Double opt-in (revisit after production).
- Inbound email parsing (replies to the contact address do not create threads in v1;
  admin replies are deferred to #175).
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
- Staff can list, change status, retry failed notifications and delete with confirmation and audit.
- Contact/newsletter submissions are rate-limited and require consent.

## Acceptance criteria

- [x] **COM-AC-01**: Provider selection matrix: production defaults to `resend`; local/CI
      defaults to `mailpit`; `smtp` is a documented alias; an explicit `resend` without
      `RESEND_API_KEY` throws; Mailpit in production is blocked unless
      `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true`. Unit test.
- [x] **COM-AC-02**: `replyTo` is included in Resend and Mailpit payloads. Unit test for
      both adapters; Mailpit integration proves delivery.
- [x] **COM-AC-03**: `.env.example`, `check-env-contract.ts`, and `release-audit.sh`
      agree on `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`,
      `CONTACT_EMAIL`, `MAILPIT_URL`; stale `SMTP_HOST` production blocking is removed.
- [x] **COM-AC-04**: `newsletter_subscribers` has status/consent/timestamps; existing
      rows backfill to `subscribed`/`legacy`; migration is additive and reversible by
      code rollback.
- [x] **COM-AC-05**: Subscribe requires explicit consent; duplicate subscribe is
      idempotent; re-subscribe clears `unsubscribed_at`; honeypot and rate limit work.
- [x] **COM-AC-06**: Unsubscribe token is HMAC-SHA256 over email + consent version +
      issue timestamp; tampered tokens are rejected via `timingSafeEqual`; tokens older
      than the max-age constant are rejected as expired; GET does not mutate; POST is
      idempotent; `UNSUBSCRIBE_SECRET` is required in production/live. Integration test.
- [x] **COM-AC-07**: Newsletter admin list/CSV include status, consent version,
      subscribed/unsubscribed timestamps; status filter works.
- [x] **COM-AC-08**: Contact submission persists before email; a simulated mail failure
      leaves the row and allows retry; notification goes to `CONTACT_EMAIL` with the
      customer `Reply-To`; customer acknowledgment is sent or explicitly disabled.
- [x] **COM-AC-09 (amended)**: Staff-only persisted contact inbox supports list, counts, status filters/transitions, retry and confirmed delete with audit. Server actions enforce `contact:manage`; test rejection for collaborator/customer.
- [ ] **COM-AC-10 (deferred)**: Original requirements for internal notes never emailed and replies logged with `provider_message_id` moved to [#175](https://github.com/jtanori/com/issues/175); not a closure criterion for #54.
- [x] **COM-AC-11**: Contact and newsletter store `consent_version` and acceptance
      timestamps from `CURRENT_LEGAL_VERSIONS`; missing consent is rejected server-side.
- [x] **COM-AC-12**: Contact/newsletter rate limits use the shared DB-backed
      `rate_limit_buckets` table and work across instances.
- [x] **COM-AC-13**: No PII (email, message body) is logged; the contact form does not
      return success when persistence fails.
- [x] **COM-AC-14**: No Postmark/provider-contract/console/List-Unsubscribe header code
      is introduced; a repo grep proves it.
- [x] **COM-AC-15**: ADR-030 Doc-Touch Matrix files are updated; the email/newsletter/
      contact runbooks are complete.

## Security considerations

- Email provider keys and `UNSUBSCRIBE_SECRET` are server-only; never expose them.
- Do not trust `role` or admin flags from the client; contact admin routes resolve the
  actor from the session/DB.
- Validate and length-limit every contact field; escape HTML in notification templates.
- Do not log emails, message bodies, tokens, or provider payloads.
- Rate-limit by IP and normalized email; return a generic success to bots for the
  honeypot path.
- Contact messages may contain personal data; admin access is staff-only, delete is confirmed; CSV export is deferred to #175.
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
  - retry and confirmed deletion controls. Reply/internal note E2E is deferred to #175.
- CI: `bash scripts/verify.sh`; release audit fixture.

## Verification

```bash
npx vitest run tests/unit/email-provider.test.ts tests/unit/unsubscribe-token.test.ts
npx vitest run tests/integration/newsletter-lifecycle.test.ts \
  tests/integration/contact-inbox.test.ts tests/integration/contact-rate-limit.test.ts tests/integration/email.test.ts
npx playwright test tests/e2e/contact-admin.spec.ts tests/e2e/newsletter-unsubscribe.spec.ts
RELEASE_AUDIT_SKIP_VERIFY=1 bash scripts/release-audit.sh
bash scripts/verify.sh
```

## Required evidence

- Provider matrix output and a Mailpit integration message showing `ReplyTo`.
- Newsletter row before/after subscribe/unsubscribe/re-subscribe (status/timestamps).
- Contact row after a forced mail failure, then a successful retry.
- Admin inbox traces: status, retry, confirmed delete; helpdesk traces deferred to #175.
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

- [x] Phase A email provider implemented and tested
- [x] Phase B newsletter lifecycle/unsubscribe implemented and tested
- [x] Phase C contact inbox implemented and tested
- [x] Phase D consent audit completed
- [x] Release audit env contract updated
- [x] ADR-030 Doc-Touch Matrix files updated
- [x] `bash scripts/verify.sh` green (or CI green with documented exception) — PR #177 CI green
- [x] Status moved to Verification, not Done, until evidence is attached

## Addendum — dependency relaxation (2026-12-04, owner-approved)

The header's dependency on ISS-126 is relaxed for scheduling only:

- Phases A–C may start once ISS-125 has merged: the only legal artifact they consume is
  `CURRENT_LEGAL_VERSIONS`, and the contact/newsletter consent columns store versions and
  timestamps, not the orders columns.
- Phase D (consent-audit completion against the orders consent columns) still requires
  ISS-126 merged; it is the final phase and may land as a follow-up commit on this issue's
  branch.
- Every acceptance criterion, in-phase ordering, and evidence requirement is unchanged.

## Scope and evidence re-baseline — 2026-12-09

Phase A/B and Phase D contact/newsletter consent are implemented. Phase C shipped only the persist-first inbox core (ISS-167); the full helpdesk is deferred to #175. AC-02/03/05/08/09/15 remain open until the current changes and tests are verified. Historical CI and local evidence predate this scope decision and must not be treated as proof of the new work. A real Resend smoke remains BLOCKED without a key.

## Historical implementation plan — delivery safety and release parity (2026-12-09)

> **Superseded 2026-12-10:** PR #177 merged as `24d9892`. The plan below is kept for review history; its “must not merge” line is historical, not current instruction.

This plan applies to the narrowed scope above; the full helpdesk remains #175.
PR #177's delivery-claim work is incomplete and must not be merged as-is.

1. **Delivery contract and migration:** Persist first; never hold a DB transaction during provider HTTP. Give initial notification, retries, and acknowledgment durable attempt identities and timestamps; fence finalization against the current attempt. Distinguish known-not-sent from unknown outcomes. Preserve legacy rows and plan expand migration and mixed-version rollout explicitly; additive schema alone does not make old writers safe.
2. **Sending and inbox:** Use short claim/finalize transactions, bounded provider calls, and provider idempotency where supported. Never automatically retry unknown outcomes or claim exactly-once delivery. Handle crash and finalization failures conservatively. Show pending/uncertain state and safe retry/delete behavior, including permissions and both locales.
3. **Audited reconciliation:** After verification, enable a staff-only operational workflow that locks/rechecks the expected attempt and state and atomically records an audit. Require explicit outcomes, provider investigation and quiescence of old workers. Staleness is not proof of non-delivery; unresolved cases remain unknown. Cover legacy acknowledgments and prevent stale workers overwriting reconciled states. Document procedure, evidence and residual risk without logging PII.
4. **Promotion safety:** Report created/updated/skipped/failed targets without values; never infer encrypted secret parity from names. Fail closed where release readiness cannot establish configuration consistency, make partial-write recovery and overwrite explicit, and handle a stale production Mailpit override when local input is blank. Verify effective DB-backed sender separately from environment seeding.
5. **Verification:** Test concurrent attempts, provider delays/errors, crash boundaries, DB finalization failure, stale-worker fencing, authorization/audit/reconciliation and legacy states; UI permissions and locales; provider headers, timeout and real Mailpit Reply-To; promotion partial writes, skipped keys and secret-safe output. Run migrations on a disposable DB, focused/full unit and integration, E2E, build, lint, typecheck, N-1/release checks. Update ADR-030 docs and `reports/ISS-127-LOCAL-EVIDENCE.md`, separating real services from stubs.
6. **Release and closure:** Push, await CI and substantive review, fix blocking findings, and merge only when clear. Keep #54 open until its amended scope and evidence are synchronized. Real Resend smoke remains BLOCKED without a key; #175 owns deferred helpdesk work.

### Remaining blockers and local handoff

- [x] Complete and test authorized, audited reconciliation. `scripts/reconcile-contact-delivery.ts` is enabled with explicit outcomes, both attempt IDs, required `--confirm-provider-checked` and `--confirm-workers-stopped`, an active `contact:manage` actor check, and an atomic locked-row update plus `admin_audit_log` row. It resolves one delivery at a time (`unchanged` keeps the other claim fenced), compares attempt IDs case-insensitively, and refuses Retry while either claim remains. Confirmed pre-send rejections are recorded as terminal failures and are retryable; unknown outcomes keep the claim. Integration tests cover attempt fencing, post-send finalization failure, confirmed rejection, and the legacy shapes. Claim creation takes a shared advisory lock; guarded rollback verifies a nonce witness through the serving database, takes the same key exclusively, persists the target and a freeze generation/status before the request, refuses a repeat while the previous outcome is unknown, and is the only rollback path. The thaw is generation-guarded, reports the stored target/status, accepts a verified no-promotion or promoted-and-restored attestation, and takes the same lock. Retention excludes and rechecks claimed rows. `OPERATIONS.md` documents the Node env-file procedure, the read-only attempt lookup, the freeze/thaw, the Vercel verification, and the rule that staleness is not proof of non-delivery.
- [ ] Finish the mixed-version rollout strategy and release-parity gate. A `PUBLIC_LAUNCH` control now fails the release contract if the Mailpit override is enabled on a published non-prerelease release (or manual production dispatch). Encrypted-value parity, targeted/partial-write drift, and independent verification of the effective DB-backed sender remain open. Verify the sender separately from `EMAIL_FROM`.
- [x] Run focused and full integration with real PostgreSQL, real Mailpit (including Reply-To), and MinIO; E2E, production build, N-1/migration rehearsal, release audit and evidence hygiene. Focused real-service run passed; PR #177 CI green for E2E, build, N-1 and release audit. Sandbox HTTP stubs are not provider evidence.
- [x] Push remaining fixes, wait for all CI and substantive review, and resolve blocking findings. PR #177 merged as `24d9892` after green CI and review resolution.
- [x] Synchronize this plan and the agreed scope/evidence to GitHub issue #54. Comment posted: https://github.com/jtanori/com/issues/54#issuecomment-7565025093. Keep #54 open until its criteria and evidence are satisfied.
- [ ] **Real Resend smoke BLOCKED by production configuration:** the authorized key in `/Users/dev/Projects/com/.env.production` is valid (domain list HTTP 200; verified domains `bune.mx`, `dharmakadabra.com`, `thanatos.mx`), but `EMAIL_FROM` is on `bretu.dev`, which is not verified for this key, and the file has no `CONTACT_EMAIL` or `UNSUBSCRIBE_SECRET`. No message was sent. Fix the sender domain and the two missing contract values, then run the smoke to a controlled recipient from a machine with outbound access. Never put the key in chat, Git, logs, or issue comments.
- [ ] Have an authorized production operator verify the actual GitHub and Vercel configuration and effective database sender; do not assume equal names imply equal secret values. Do not promote or alter production settings without authorization.


## Closeout evidence — 2026-12-10

- PR #177 merged as `24d9892`; all six CI gates and the focused delivery tests are green.
- Focused local run: `npx vitest run tests/integration/email.test.ts tests/integration/contact-inbox.test.ts tests/integration/newsletter-lifecycle.test.ts tests/integration/newsletter.test.ts tests/integration/contact-rate-limit.test.ts tests/unit/contact-newsletter-actions.test.ts tests/unit/email-provider.test.ts tests/unit/email.test.ts` — **8 files / 84 tests passed**, including the Mailpit `Reply-To` integration and the contact persist/retry/authorization cases.
- `npx vitest run tests/unit/release-audit-checks.test.ts` — **32 tests passed** (env-contract / release-audit matrix).
- Remaining #54 evidence: the real Resend smoke is still **BLOCKED** by the sender-domain configuration recorded below, and an authorized operator still needs to verify the effective GitHub/Vercel/database sender. The helpdesk remainder is explicitly moved to #175 and is not a closure criterion for the narrowed #54 scope.
