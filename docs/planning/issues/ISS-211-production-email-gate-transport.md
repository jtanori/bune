# ISS-211: the production email gate names a transport that delivers (G-S04)

- **Issue**: ISS-211
- **Status**: Done (2026-12-06) — transport selection is unified between the release gate and the runtime; unit and integration tests are green. **Owner waiver recorded:** the "end-to-end proof against a real Mailpit" criterion is accepted as deferred. CI's Gate 6 does exercise the runtime mail path against the real Mailpit container, but no run is cited here that isolates the transport decision itself, and the local bundle used a Mailpit-compatible stub (`reports/ISS-211-LOCAL-EVIDENCE.md`: "No real Mailpit"). Waiver taken by the owner on 2026-12-06 when closing #118. See §Owner waiver below.
- **Epic**: `EPIC-012` (post-baseline hardening & operational maturity)
- **Priority**: **High** — production could pass the deploy gate with transactional mail going nowhere
- **Subsystem**: `src/modules/email/transport.ts` (new), `src/modules/email/service.ts`, `scripts/check-env-contract.ts`, `scripts/deploy/env-manifest.ts`, `scripts/check-settings-audit.ts`, `.env.example`, `.env.production.example`
- **GitHub**: #118 — https://github.com/jtanori/com/issues/118
- **Finding**: `GLOBAL-AUDIT.md` §18.2 **G-S04**; `SETTINGS-MATRIX.md` §2 and §6.1
- **Decision record**: [ADR-036](../../adr/ADR-036-email-transport-selection.md) (new)
- **Found by**: settings audit (category 13)

## Problem

Two independent pieces of code disagreed about how production sends email, and
nothing compared them.

The release gate (`scripts/check-env-contract.ts:287`) **blocked** a deploy when
`SMTP_HOST` was missing or pointed at localhost, and
`scripts/deploy/preflight.ts:48` promoted `PROD_SMTP_HOST`/`PROD_SMTP_PORT` for
it. No runtime code read either variable.

The sender (`src/modules/email/service.ts`) chose on a different axis:

```ts
if (process.env.NODE_ENV === "production" && resendApiKey) {
  return sendResendEmail(resolved, resendApiKey);
}
return sendMailpitEmail(resolved);   // ← production lands here with no key
```

So the gate certified a host that could not affect delivery, and the runtime
silently fell back to **Mailpit in production**. An operator could satisfy every
blocking check, deploy, and have every order confirmation and contact
notification captured by a local capture server while the deploy page said
green. Nothing errored. Nothing was delivered.

The audit's own words: *"an operator can pass the gate with transactional mail
silently going to Mailpit … do not leave a gate pointing at nothing."*

## Scope

### 1. One pure function decides

`src/modules/email/transport.ts` exports `resolveEmailTransport(env)`, which
takes the environment as an argument and returns
`{ transport, blocked, reason, detail }`. It imports nothing from `db` and
performs no I/O, so it is unit-testable and can be called from a script.

Both consumers call it:

- **runtime** — `EmailService.send()` resolves, then `deliver()` dispatches;
- **release gate** — `checkEnvContract()` resolves with `NODE_ENV: "production"`
  and emits one `block`/`pass` row.

They can no longer drift, because there is one implementation.

### 2. The rule

| Selection | Production | Non-production |
|---|---|---|
| `resend` + `RESEND_API_KEY` | **pass**, Resend over HTTPS | pass, Resend |
| `resend`, no key | **block** — nothing can deliver | block only in prod |
| `mailpit` | **block** — captures mail locally, which is the original defect | pass |
| `smtp` | **block** — no SMTP transport is implemented, so `SMTP_HOST` is read by nothing | resolves to Mailpit |
| unset + key | **pass**, inferred Resend | pass, Mailpit |
| unset, no key | **block** — production has no way to deliver | pass, Mailpit |
| unknown value | **block**, named in the detail | block in prod |

`deliver()` refuses to fall back: `resend` without a key throws rather than
dropping into Mailpit, which is the exact silent path the finding named.

### 3. `EMAIL_PROVIDER` becomes real

It was declared in `.env.example` as `EMAIL_PROVIDER=smtp` and described in ADR-035
as *"legacy/unused until ISS-127"*, while `env-manifest.ts` filed it under
`targets: "never"`. It is now the selector: read at runtime, read by the gate,
and `targets: "vercel", required: true` so production can state its transport
instead of inferring it from whether a key happens to exist.

The historical value `smtp` is still accepted and keeps its local meaning
(Mailpit), because `.env.example` and CI fixtures carry it.

### 4. `SMTP_HOST` stops being required, and stops being a blocker

Promoting a value nothing reads is how G-S04 happened. The entries stay in the
manifest (an operator may hold them while migrating) but lose `required: true`.
A localhost value is now a `warn`, not a `block`, because with
`EMAIL_PROVIDER=resend` it is genuinely inert — pretending otherwise was the
defect.

### 5. The settings audit stops exempting them

`KNOWN_UNREAD` had `SMTP_HOST` and `SMTP_PORT`. Both entries are deleted: the
resolver reads them. `KNOWN_UNREAD` goes 10 → 7, and deleting the reader now
fails `settings-no-dead-vars`.

## Out of scope (deliberate)

- **No SMTP transport implementation.** Adding `nodemailer` or similar is a new
  dependency and needs its own ADR; ADR-036 records why the gate stops requiring
  it rather than why a transport was written. Production must use Resend until
  someone takes that on. This is stated in the failure message an operator sees.
- No Postmark/multi-provider adapter (still tracked under ISS-127 / matrix §4).
- No change to the Mailpit or Resend *payloads* — ISS-167's `Reply-To` and
  ADR-034's sender resolution are untouched.

## Acceptance criteria

- [x] One function decides the production transport, used by both the runtime and
      the release gate. (`resolveEmailTransport`)
- [x] A production environment whose mail cannot be delivered **blocks** the
      deploy. (4 blocking cases asserted in `release-audit-checks.test.ts`)
- [x] Mailpit can never be selected in production, by any combination of
      variables. (unit: *never resolves to Mailpit in production*)
- [x] The runtime never falls back to Mailpit when Resend is selected without a
      key. (unit: *refuses to fall back*; `deliver()` throws)
- [x] `EMAIL_PROVIDER` is read, honoured, and can be set in production.
- [x] `SMTP_HOST`/`SMTP_PORT` are no longer required by the manifest, and a
      localhost value is a warning rather than a fictional blocker.
- [x] The settings audit no longer exempts `SMTP_HOST`/`SMTP_PORT`; both are
      proven read. (`KNOWN_UNREAD` entries removed)
- [x] An unknown `EMAIL_PROVIDER` value is reported, not silently ignored.
- [x] The existing `.env.production.example` invariant (every value empty) is
      preserved, with the required value documented in a comment.
- [ ] End-to-end proof against a **real** Mailpit — this sandbox used a
      Mailpit-compatible HTTP stub; the integration test asserts the delivery
      contract, not Mailpit's own behaviour. CI runs the real one.

## Test requirements

| Level | File | Proves |
|---|---|---|
| Unit | `tests/unit/email-transport.test.ts` (new, 10) | every selection branch, `deliver()` dispatch and refusal |
| Unit | `tests/unit/release-audit-checks.test.ts` (updated) | the gate blocks the four undeliverable shapes; passes a valid one; `smtp-host` is now `warn` |
| Unit | `tests/unit/push-env.test.ts` (updated) | `EMAIL_PROVIDER` is pushed; manifest/template parity holds |
| Integration | `tests/integration/email.test.ts` | sends through `EmailService` to a Mailpit-compatible endpoint and confirms receipt |

## Verification instructions

```bash
# Prerequisites: PG on :5433 with migrations + seed; a Mailpit-compatible
# endpoint on :8026 (real Mailpit in CI, the stub in the sandbox).
DATABASE_URL="postgres://commerce@127.0.0.1:5433/commerce" \
MAILPIT_URL="http://127.0.0.1:8026" NODE_ENV=test \
  npx vitest run tests/integration/email.test.ts tests/integration/contact-inbox.test.ts

npx vitest run tests/unit/email-transport.test.ts tests/unit/release-audit-checks.test.ts
npm run typecheck && npm run lint && npm run audit:settings
```

## Documentation updates required

- `.env.example`, `.env.production.example` — **done**
- `docs/adr/ADR-036-email-transport-selection.md` — **new**
- `docs/operations/SETTINGS-MATRIX.md` §2, §3, §6.1 — **done**
- `docs/operations/DEPLOYMENT.md` env table (`SMTP_*` no longer required,
  `EMAIL_PROVIDER` required) — **done**
- `docs/architecture/INTEGRATIONS.md` — transport selection — **done**
- `docs/planning/ISSUES.md` row — **done**

## Completion checklist

- [x] Implementation
- [x] Unit + integration tests
- [x] ADR for the selection rule
- [x] Docs updated in the same change
- [x] Audit clean with exemptions removed
- [ ] Real-Mailpit integration evidence (CI)
- [ ] Owner sign-off for closure (ADR-033)

## Evidence

`reports/ISS-211-LOCAL-EVIDENCE.md`

## Owner waiver (2026-12-06)

One acceptance criterion is waived rather than met: *"end-to-end proof against a real
Mailpit"*. It stays unticked above.

**What is true.** The transport decision is unified — `resolveEmailTransport` is the
single function the release gate and the runtime both call, `EMAIL_PROVIDER` is
required in production, Mailpit cannot be selected there, and `SMTP_HOST`/`SMTP_PORT`
are no longer required by the deploy manifest. Unit and integration coverage is green.

**What is not true.** No run is cited here that proves the transport decision against
a real Mailpit container in isolation. The local bundle used a Mailpit-compatible stub
and says so in its own words (`reports/ISS-211-LOCAL-EVIDENCE.md`: *"No real
Mailpit."*). CI's Gate 6 does drive the runtime mail path against the real container,
which narrows the gap, but it does not isolate this decision.

**Why waive instead of reopening.** The implementation and the gate it hardens are on
`main` and working; the missing item is a proof style, not a behaviour. Reopening
#118 would not produce it either — it needs a dedicated integration test, which is a
new task with a new number.

**The debt.** If that test is ever written, cite it here and remove this section.
Until then, treat "proven against a real endpoint" as **not** a claim this issue makes.
