# Email providers: Resend and Mailpit

How this starter sends transactional and marketing email, how to configure it,
and what it deliberately does not do.

- **Decision record:** [ADR-036](../adr/ADR-036-email-transport-selection.md)
  (selection is one pure function; ISS-127 amendment covers the production
  contract).
- **Code:** `src/modules/email/` (`transport.ts` decides, `resend.ts` and
  `mailpit.ts` deliver, `service.ts` composes).
- **Issue:** ISS-127 (epic EPIC-012).

## The short version

| Where | `EMAIL_PROVIDER` | Deliveries go to |
| --- | --- | --- |
| Local development, sandbox, CI | `mailpit` (default) or `smtp` (legacy alias) | The Mailpit capture endpoint — nothing leaves the machine |
| Staging | `mailpit` + `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true` | Mailpit, and the release gate says so as a **warning** |
| Production | `resend` + `RESEND_API_KEY` | Resend over HTTPS |

There is **no SMTP transport**. `EMAIL_PROVIDER=smtp` is accepted as a legacy
alias for Mailpit outside production and is refused in production with a message
that names Resend as the working option. `SMTP_HOST`/`SMTP_PORT` are still
readable and promotable for the day that changes, and nothing reads them today.

## Why selection is not an admin setting

A transport change alters **which third party sees customer mail**. It cannot be
validated from a form (the key is a secret the form must never render), and it
must be identical for the release gate and the running application. So the
selection lives in the environment, and both sides call the same pure function:

```ts
resolveEmailTransport(env): {
  transport: "resend" | "smtp" | "mailpit" | null;
  blocked: boolean;
  reason: string;   // e.g. "resend", "mailpit-override", "resend-without-key"
  detail: string;   // operator-readable explanation
}
```

`EmailService.send()` calls it at runtime; `scripts/check-env-contract.ts` calls
it with `NODE_ENV: "production"` as a `block` check. They cannot drift, because
there is only one implementation.

## Variables

| Variable | Where | Required | Notes |
| --- | --- | --- | --- |
| `EMAIL_PROVIDER` | env | production | `resend` \| `mailpit` \| `smtp` (legacy). Unset in production infers Resend from the key; unset elsewhere means Mailpit. |
| `RESEND_API_KEY` | secret | production | Resend fails closed without it: no silent Mailpit fallback. |
| `EMAIL_FROM` | admin setting `email.fromAddress` | seeded | Verified sender on the provider. Resolved from the database (ADR-034) so an admin can edit it; `EMAIL_FROM` seeds that setting. |
| `EMAIL_REPLY_TO` | env (CONFIG_VAR `email.replyToAddress`) | optional | Default `Reply-To` for transactional mail. A per-message `replyTo` always wins. |
| `MAILPIT_URL` | env | optional | Default `http://localhost:8026`. |
| `EMAIL_ALLOW_MAILPIT_IN_PRODUCTION` | env | optional | Staging escape hatch. **Only the literal `true`** counts. |
| `CONTACT_EMAIL` | env (CONFIG_VAR `email.contactAddress`) | production | Destination for contact-form notifications, and the `Reply-To` on the visitor acknowledgment. |
| `CONTACT_ACKNOWLEDGMENT` | env | optional | `disabled` turns the visitor "we received your message" email off without losing the stored row. |
| `UNSUBSCRIBE_SECRET` | secret | production | Signs unsubscribe links. Required in production; ≥16 characters. |

The release gate (`scripts/check-env-contract.ts`) blocks a production deploy
without a delivering transport, a nonblank `EMAIL_FROM` (presence only, not
sender verification), `CONTACT_EMAIL`, or `UNSUBSCRIBE_SECRET`. `EMAIL_FROM`
seeds the admin `email.fromAddress` setting, but the gate does not currently
validate it independently; confirm the sender is verified on the provider
domain. The gated variables are carried by
`scripts/deploy/env-manifest.ts`, `.env.production.example`, the preflight
`PROD_*` map, and the CI/release fixtures, so a deploy cannot satisfy the gate
with a value the promotion script never pushes.

`EMAIL_ALLOW_MAILPIT_IN_PRODUCTION=true` is a staging-only exception: the gate
warns instead of passing, but it still permits the deploy. Public launches are
separate: the release workflow sets `PUBLIC_LAUNCH=true` for a published
non-prerelease release (or a manual production dispatch), and the
`email-public-launch` check then fails if the Mailpit override is enabled.
Matching Vercel configuration is not enough; captured mail never delivers.

## Controlled Resend smoke

The repository ships a one-off operator smoke for the production Resend path:

```bash
npm run smoke:resend -- --env-file .env.production --dry-run
npm run smoke:resend -- --env-file .env.production --to <controlled-recipient>
```

It prints only the provider result id and the sender/recipient domains. It never
prints the API key, sender address, recipient address, or message body. The
`--dry-run` form validates the file and transport selection without sending.

A live run is provider evidence, not a substitute for the integration suite. If
Resend rejects the sender domain, the output names the domain and the provider
message; fix the domain verification under the key's account rather than
switching providers or weakening the gate.

## Reply-To: who gets the answer

Every message is sent **from** the store domain and authorised by it. When a
customer should be able to reply, their address goes in `Reply-To`:

- **Contact notifications:** `From` is the store, `Reply-To` is the visitor.
  Putting the visitor in `From` would break SPF/DKIM alignment and turn the form
  into an open relay (finding F-S02).
- **Order confirmations and other transactional mail:** `EMAIL_REPLY_TO` fills
  the default so a reply reaches a monitored mailbox rather than a no-reply
  address.

Resend receives `reply_to`; Mailpit receives a structured `ReplyTo`.

## Testing locally

```bash
docker compose up -d mailpit        # UI on :8026, SMTP capture on :1026
EMAIL_PROVIDER=mailpit npm run dev
```

Open <http://localhost:8026> to read captured mail. In CI and the sandbox a
stub Mailpit is started by `scripts/sandbox/mailpit-stub.cjs`; the same HTTP API
is what `sendMailpitEmail` talks to.

## Operating production

1. Verify the sending domain in Resend and use an address on it for
   `EMAIL_FROM`. An unverified sender is the most common cause of "mail is
   silently filtered".
2. Set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `CONTACT_EMAIL`, and
   `UNSUBSCRIBE_SECRET` (generate with `openssl rand -base64 32`).
3. Run the release audit; `email-transport` must be `pass`, not `warn`. A `warn`
   means the Mailpit escape hatch is still on.
4. Rotating `UNSUBSCRIBE_SECRET` invalidates every unsubscribe link already
   sent. That is an intentional consequence (links are stateless); schedule the
   rotation with a support note, or leave it alone.

### What is never logged

Recipients and message bodies are PII. Neither transport logs them, the contact
and newsletter services never log an address or a body, and the rate-limit key
is a truncated SHA-256 of the coarse fingerprint (`contact:ip:…`), never the
address or IP itself — the bucket row outlives the request, so it must not be
readable.

The rule is enforced in three places:

| Check | What it proves |
| --- | --- |
| `tests/unit/email-provider.test.ts` → "transports log nothing about the message" | Neither transport touches the console, for any message. |
| `tests/unit/no-pii-logs.test.ts` | Subscribe and contact flows log nothing at all — including on their error paths — and the persisted limiter key contains no cleartext address. |
| `scripts/check-security-smoke.ts` → `log-hygiene` | The repository-wide scan in the release audit: no console output referencing secrets. |

## Deliberately out of scope

Recorded here so the omissions are decisions, not accidents (ISS-127):

- A Postmark (or any third) adapter.
- A provider interface/contract abstraction around Resend and Mailpit.
- A console transport.
- `List-Unsubscribe` / `List-Unsubscribe-Post` headers. The newsletter contract
  is a **visible, signed link** in the message; one-click headers need their own
  deliverability decision.
- Double opt-in. Newsletter signup is single opt-in in v1, with explicit,
  server-validated consent and the accepted privacy version recorded.

## Related

- [Communications domain](../domains/communications.md) — newsletter lifecycle,
  the contact inbox, and consent capture.
- [Security](../security/SECURITY.md) — PII, rate limits, the unsubscribe
  secret.
- [Operations](../operations/OPERATIONS.md) — runbooks for a mail outage.

## Submission rate-limit proxy requirement

Contact and newsletter submissions use separate normalized-email and IP buckets when an address is available, including server actions. Like the API routes, the actions read the first `X-Forwarded-For` value, falling back to `X-Real-IP`. The ingress must strip client-supplied forwarding headers and supply trusted values; otherwise IP limits can be spoofed. When neither header is present only the email bucket applies. The limiter fails open on database errors and is not an abuse-prevention guarantee. IP is checked first so an already-limited IP cannot consume email quota; however, an attacker with multiple IPs can still exhaust a victim address's email bucket because the address is unauthenticated.
