# Communications domain: email, newsletter, contact inbox, consent

The outward-facing communications of the store: transactional email, the
newsletter list, and the contact inbox. ISS-167 built the inbox; ISS-127 built
the rest (epic EPIC-012).

Companion docs: [email providers](../guides/EMAIL-PROVIDERS.md) ·
[legal compliance](../guides/LEGAL-COMPLIANCE.md) · [security](../security/SECURITY.md)

## Modules

| Module | Responsibility |
| --- | --- |
| `src/modules/email/` | Transport selection (`transport.ts`), Resend and Mailpit delivery, message composition (`service.ts`), templates (`templates/`). |
| `src/modules/marketing/` | Newsletter lifecycle (`newsletter-service.ts`), pure helpers (`newsletter.ts`), CSV export (`newsletter-csv.ts`), stateless unsubscribe tokens (`unsubscribe-token.ts`), the page's server half (`unsubscribe-service.ts`), the welcome email (`newsletter-welcome.ts`). |
| `src/modules/contact/` | Persist-first submissions, the acknowledgment email, inbox transitions and audit, the limiter fingerprint policy. |
| `src/modules/rate-limit/` | The shared DB-backed fixed-window limiter (`rate_limit_buckets`). |
| `src/modules/compliance/communications-consent.ts` | Resolves which privacy version the public forms record. |

## Consent (the invariant)

Both public forms — newsletter and contact — require **explicit, server-validated
consent** to the privacy notice. The checkbox is a convenience; the server check
is the control:

1. The form posts `consent` (`"on"` from a checked checkbox, or a literal `true`
   from the API).
2. The action/route normalizes it (`consentAccepted`) — only `true`, `"on"`,
   `"true"`, `"1"`, `"yes"` count. Anything else, including a missing field, is a
   refusal.
3. The accepted **privacy version** is resolved server-side from the legal
   bundle (`resolveCommunicationsConsent`) — never sent by the client, never
   hard-coded. It is stored with the acceptance timestamp on the row.
4. A refusal writes nothing and, on the newsletter, does not consume rate-limit
   budget (the contact form checks consent before the limiter for the same
   reason: a visitor who forgot the checkbox can fix it and retry).

The checkbox itself is `components/ui/consent-checkbox.tsx`: a `Checkbox` with
the policy link **outside** the toggle target, so clicking "privacy notice" opens
the notice instead of ticking the box.

## Newsletter lifecycle

`newsletter_subscribers` carries `status` (`subscribed` | `unsubscribed`),
`consent_version`, `subscribed_at`, `unsubscribed_at` (migration 0012, an expand
migration with a backfill for pre-consent rows: `subscribed`, `subscribed_at =
created_at`, `consent_version = 'legacy'`).

**Subscribe** is an idempotent read-then-write inside one transaction (row lock
on `lower(email)`), because the identity is the functional unique index on
`lower(email)` and two concurrent signups must not both insert:

| Situation | Result status |
| --- | --- |
| No row | `subscribed` — insert, welcome email sent |
| Row already `subscribed` | `duplicate` — source and consent version refreshed, no second greeting, timestamps untouched |
| Row `unsubscribed` | `resubscribed` — `unsubscribed_at` cleared, `subscribed_at` reset, welcome email sent |
| No consent version | `consent_required` — nothing written |
| Invalid address | `invalid` — nothing written |
| Over the rate limit | `rate_limited` — nothing written |
| Unexpected failure | `error` |

**No row is ever deleted.** "Do not mail this person" is a fact that must survive
the next subscribe attempt.

**Unsubscribe** flips the status and stamps `unsubscribed_at`. It is idempotent:
a second confirmation is `already_unsubscribed`, not an error, and does not churn
the timestamp.

### Unsubscribe links are stateless and signed

```
payload = `${email}|${consent_version}|${issued_at_seconds}`
token   = base64url(payload) + "." + base64url(HMAC-SHA256(payload, UNSUBSCRIBE_SECRET))
```

- Verified with `timingSafeEqual` (length checked first) so the endpoint is not a
  byte-oracle.
- Maximum age 180 days; older tokens are **expired** (a distinct reason the page
  can explain), and a token from the future beyond a 5-minute skew is rejected.
- `UNSUBSCRIBE_SECRET` is required in production. Without it the welcome email is
  **not sent** — a subscription confirmation with no way out is worse than none.
- The page shows the address **masked** (`a••@example.test`); the token
  authorises exactly one action and reveals nothing else.

### GET does not mutate

`/[locale]/unsubscribe?token=…` and `GET /api/v1/newsletter/unsubscribe` verify
the token and render the confirmation form. **Only the POST** (a real button
press) unsubscribes. This is not politeness: mail scanners and link-preview bots
fetch every URL in a message, and a mutating GET would let them unsubscribe
people silently.

### Welcome email

Sent after the subscribe commits, best-effort (a mail outage costs a greeting,
never the opt-in). It carries a **visible** signed unsubscribe link in both the
HTML and text parts and, deliberately, **no** `List-Unsubscribe` headers — the
one-click header is a separate deliverability decision.

## Contact inbox

**Persist first.** The row is written before the store is notified:

1. Honeypot → dropped silently (no row, no log, success-shaped response).
2. Validate → `invalid` with field errors, nothing written.
3. Consent → `consent_required`, nothing written.
4. Rate limit → `dropped` with a retry hint, nothing written.
5. Insert the row (point of no return).
6. Notify the store (`From` store, `Reply-To` visitor). A failure is recorded on
   the row as `notification_status = 'failed'` with the error, and the visitor is
   told the message was stored — because it was.
7. Acknowledge to the visitor (`acknowledgment_status`): independent of step 6,
   because the two emails have independent deliverability. `CONTACT_ACKNOWLEDGMENT=disabled`
   turns it off without losing the row.

`POST /api/v1/contact` returns `202` for a stored enquiry (stored, not
necessarily delivered), `422` for validation or missing consent, `429` when rate
limited, and `503` only when the row could not be written — the one case where
the caller must retry.

### Inbox operations (`/admin/contact`, capability `contact:manage`)

Statuses are `open → read → replied`, with `spam` reachable from any state and
recoverable (`spam → open`) because a false positive must be fixable. Every
mutation writes one `admin_audit_log` row. The service also exposes retry of a
failed notification and delete-with-confirmation (audited without the content),
but the current inbox renders only the status transitions — the controls and the
rest of the helpdesk are tracked in [#175](https://github.com/jtanori/com/issues/175).

## Rate limiting

One table (`rate_limit_buckets`, unique on `(key, window_start)`) counts for both
public forms, so every instance agrees:

```sql
INSERT INTO rate_limit_buckets (key, window_start, count, expires_at)
VALUES (…, 1, …)
ON CONFLICT (key, window_start) DO UPDATE SET count = rate_limit_buckets.count + 1
RETURNING count
```

- Policy: 10-minute window, 5 attempts, for `contact` and `newsletter`.
- Keys are `scope:kind:digest` (`contact:ip:9f2c…`, 40 hex chars), where the
  digest is a truncated SHA-256 of the coarse fingerprint. The row persists for
  the window, so storing `contact:ip:203.0.113.7` would put a client address (and,
  on the action path, a customer email) into a table indefinitely. Hashing costs
  nothing the counter needs: the same fingerprint still maps to the same key.
  Never message content; keys are not logged.
- A rejected attempt is recorded but does not extend the window.
- Limiter outage → `null` → callers fail **open**: a spam control must not take
  the contact form down. The honeypot and the persisted row remain.
- `pruneRateLimitBuckets` removes closed windows; safe to call from a job.

## Admin surfaces

- `/admin/newsletter` — list with status, consent version, and both timestamps;
  status filter (subscribed / unsubscribed / all) with counts; search.
- `…/export` — the same filters, streamed `text/csv`, seven columns:
  `email,source,status,consent_version,subscribed_at,unsubscribed_at,created_at`.
  A missing timestamp is an empty field, never a fabricated date.
- `/admin/contact` — inbox and status transitions; the audited retry/delete actions exist server-side but have no rendered control yet (see above and #175).

Both admin surfaces are PII: access is capability-gated and nothing is logged.
