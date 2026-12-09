# ADR-036: Email Transport Selection Is One Pure Function

- **Status:** Accepted
- **Date:** 2026-12-06
- **Issue:** ISS-211 (audit finding G-S04)
- **Amends:** ADR-035 §"Findings that are *not* part of this decision" item 1, which recorded the
  `SMTP_HOST` gate mismatch and left it to its own issue.
- **Related:** ADR-034 (the sender address is an admin setting, resolved by the caller)

## Context

Production email had two authorities and no referee.

`scripts/check-env-contract.ts` **blocked** any production deploy whose
`SMTP_HOST` was missing or pointed at localhost, and `scripts/deploy/preflight.ts`
carried `PROD_SMTP_HOST`/`PROD_SMTP_PORT` into the production env map for the
same reason.

No runtime code read either variable. `src/modules/email/service.ts` chose a
transport like this:

```ts
if (process.env.NODE_ENV === "production" && resendApiKey) {
  return sendResendEmail(resolved, resendApiKey);
}
return sendMailpitEmail(resolved);
```

There are three distinct defects in that pair, and they compound:

1. **The gate validated a variable nobody read.** An operator could set
   `SMTP_HOST` to a real host, deploy, and observe no change in delivery.
2. **The runtime silently fell back to Mailpit in production.** Missing
   `RESEND_API_KEY` did not fail; it routed customer mail to a capture server.
3. **Neither side knew about the other.** The gate and the sender could each be
   "correct" and jointly wrong, and no test compared them.

Consequence: a green deploy with zero transactional email delivered and no error
anywhere. G-S04 is the audit's own write-up of this.

## Decision

**Transport selection is one pure function, and both authorities call it.**

`src/modules/email/transport.ts`:

```ts
resolveEmailTransport(env: TransportEnv): {
  transport: "resend" | "smtp" | "mailpit" | null;
  blocked: boolean;
  reason: string;
  detail: string;
}
```

- Pure: no `db`, no network, environment passed as an argument.
- Called by `EmailService.send()` at runtime.
- Called by `checkEnvContract()` with `NODE_ENV: "production"` as a `block`-severity check.
- `deliver(transport, options, deps)` dispatches and **never falls back**.

### The rule

| Selection | Production | Non-production |
|---|---|---|
| `resend` + key | pass | pass |
| `resend`, no key | **block** | block |
| `mailpit` | **block** — this is the G-S04 defect | pass |
| `smtp` | **block** — unimplemented, so `SMTP_HOST` is read by nothing | Mailpit |
| unset + `RESEND_API_KEY` | pass (inferred) | pass (Mailpit) |
| unset, no key | **block** | pass (Mailpit) |
| unknown value | **block** | block |

### `EMAIL_PROVIDER` becomes the selector

Previously declared, documented as "legacy/unused until ISS-127", and filed in
the deploy manifest under `targets: "never"`. It now decides, is required in
production, and is promoted to Vercel. Production states its transport instead
of inferring it.

The historical value `smtp` stays accepted and keeps its local meaning
(Mailpit), because `.env.example`, the docker-compose default and CI fixtures
carry it. It is refused in production with a message that names the fix.

### `SMTP_HOST` / `SMTP_PORT` stop being required

They remain in the manifest as promotable-but-optional and in both templates,
so an operator migrating to a future SMTP implementation is not blocked. A
localhost value is a `warn`, not a `block`: with `EMAIL_PROVIDER=resend` the
variable is inert, and inventing a blocker for an inert value is how G-S04
started.

## Amendment: ISS-127 (2026-12-09) — Resend production email

ISS-127 (epic EPIC-012) finished what this ADR started and added the pieces the
first pass deliberately deferred. The decision above is unchanged; these are the
additions:

**1. The staging escape hatch is explicit and loud.**

`EMAIL_ALLOW_MAILPIT_IN_PRODUCTION` (`true` only — any other value keeps the
block) lets a *staging* deployment run the production build with captured mail.
The release gate reports that configuration as a **WARN**, not a pass: mail is
captured, nothing is delivered, so calling it clean would be the same lie G-S04
was about. It is promotable in the manifest precisely so an operator can see it
and remove it before a public launch.

**2. `replyTo` is a first-class message field.**

`SendEmailOptions.replyTo` maps to Resend's `reply_to` and to Mailpit's
structured `ReplyTo`. The contact form uses it (the visitor in `Reply-To`, the
store in `From`, never the reverse); `EMAIL_REPLY_TO` supplies a deployment
default for transactional mail when no per-message value exists. An explicit
per-message value always wins. `EMAIL_REPLY_TO` is a classified CONFIG_VAR
(`email.replyToAddress`) rather than an admin setting, because it is read while
composing a message and cannot be validated from a form.

**3. Two more production requirements.**

- `CONTACT_EMAIL` (block): the contact inbox has no destination without it.
- `UNSUBSCRIBE_SECRET` (block, ≥16 chars): signs the stateless unsubscribe link.
  Without it production cannot issue a link that verifies, so the welcome email
  is skipped rather than sent with no way out (ISS-127 AC-06).

`EMAIL_FROM` stays an admin setting (`email.fromAddress`, ADR-034); the release
gate's requirement is satisfied by the seeded default and the setting remains
operator-editable.

**4. Release-audit parity.**

`scripts/deploy/env-manifest.ts`, `.env.production.example`,
`scripts/deploy/preflight.ts` (`PROD_*` map), and the CI/release workflow
fixtures carry all four variables together, so a deploy cannot satisfy the gate
with values the promotion script never pushes.

**Verification added:** `tests/unit/email-provider.test.ts` (the full matrix as
data, both `replyTo` payloads, transport silence), the ISS-127 production
contract block in `tests/unit/release-audit-checks.test.ts`, and
`tests/unit/push-env.test.ts` parity.

## Consequences

**Good**

- The gate and the runtime cannot disagree: there is no second implementation to
  drift.
- "Production cannot deliver email" is now a **deploy-time** failure instead of
  a silent runtime fallback discovered by a customer.
- The rule is unit-testable without a database, a mail server or a deploy.
- `KNOWN_UNREAD` loses both entries, so the settings audit fails if a transport
  stops reading `SMTP_HOST`/`SMTP_PORT`.

**Bad / accepted**

- **There is still no SMTP transport.** The gate no longer pretends otherwise.
  Selecting `smtp` in production is a hard error that names Resend as the
  working option. Writing an SMTP client is a new dependency and a separate
  decision; ADR-035's alternative ("implement a real SMTP transport *or* move
  the gate to the variables that actually send") is resolved by taking the
  second branch explicitly rather than by accident.
- Operators who previously satisfied the gate with `SMTP_HOST` only will now
  fail the gate until they set `EMAIL_PROVIDER=resend` and a key. That is the
  intended breaking change: their previous configuration delivered nothing.
- `EMAIL_PROVIDER` moves from `targets: "never"` to required in production, so
  the promotion script's validation set changes; `push-env` fixtures were
  updated with it.

## Alternatives rejected

| Alternative | Why |
|---|---|
| Delete the `SMTP_*` gate and require nothing | Removes the only check that could notice undeliverable mail, and leaves the "production sends to Mailpit" path intact. Cheapest, wrong. |
| Implement a real SMTP transport now | New dependency, new ADR, and no operator has asked for it — Resend already works over HTTPS. Recorded as out of scope so the choice is visible, not forgotten. |
| Keep two code paths and add a test that they agree | The test would assert equality of two implementations forever; deleting one of them is strictly better than testing that they match. |
| Make the transport an admin setting (ADR-035 style) | A transport change is a deployment property: it alters which third party sees customer mail, and it cannot be validated without a key that an admin form must never render. Environment is the right home. |

## Verification

- `tests/unit/email-transport.test.ts` — every branch of the table above, plus
  `deliver()` dispatch and refusal.
- `tests/unit/release-audit-checks.test.ts` — the gate blocks all four
  undeliverable production shapes, passes the valid one, and demotes
  `smtp-host` to `warn`.
- `tests/unit/push-env.test.ts` — `EMAIL_PROVIDER` is pushed and the manifest
  matches `.env.production.example` exactly.
- `tests/integration/email.test.ts` — `EmailService.send()` delivers through a
  Mailpit-compatible endpoint and the message is readable afterwards.
