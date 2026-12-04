# ISS-105: Implement outbound payment intent/session creation for Stripe & Conekta

- **Status**: Done
- **Epic**: `EPIC-010`
- **Priority**: P2 (Medium)
- **Labels**: `payments`, `checkout`, `hardening`
- **Subsystem**: `src/modules/payments/`, `src/app/actions/commerce.ts`

## Problem & Audit Evidence
`src/modules/payments/{stripe,conekta,service}.ts` implement real HMAC-SHA256 webhook verification, replay protection (`processed_webhook_events`), and stock commit/release, but lack outbound HTTP calls (`fetch` to Stripe `/v1/checkout/sessions` or `/v1/payment_intents` and Conekta `/orders`) to initiate a payment session during checkout when provider API keys are configured.

## Scope & Implementation Plan
1. Add outbound session/intent creation methods to `src/modules/payments/stripe.ts` and `src/modules/payments/conekta.ts` using native `fetch` (zero bloated SDK dependencies required, or lightweight typed REST calls):
   - When `STRIPE_SECRET_KEY` / `CONEKTA_PRIVATE_KEY` is configured, perform the outbound POST request to create the payment intent/checkout session and store the returned `externalId` / `redirectUrl`.
   - When keys are absent (`not_configured`), preserve the deterministic `test` provider flow for local development and CI.
2. Wire outbound session creation into the checkout service.
3. Add unit tests with mocked `fetch` verifying exact Stripe and Conekta request headers, payloads, and error handling.

## Acceptance Criteria
- [x] Stripe adapter constructs and sends a valid `application/x-www-form-urlencoded` request to `https://api.stripe.com/v1/payment_intents` (or `/v1/checkout/sessions`) when `STRIPE_SECRET_KEY` is set.
- [x] Conekta adapter constructs and sends a valid JSON request to `https://api.conekta.io/orders` when `CONEKTA_PRIVATE_KEY` is set.
- [x] Unconfigured environments explicitly report `not_configured` and keep the deterministic no-provider checkout flow used by E2E/integration tests.
- [x] Unit tests verify outbound request formatting, response parsing, and failure handling.
- [x] The checkout page/client consumes `redirectUrl` (redirect to Stripe/Conekta) and renders the translated `Checkout.payment*` error states.
      — Implemented in PR #34 (`96d5436`); CI run
      [47086218425](https://github.com/jtanori/com/actions/runs/47086218425) (head `74a0096`):
      **all six gates ✓**, including the 8 planner/catalog-parity unit tests (Gate 3) and the
      4 new E2E tests (Gate 6: `payment_failed`/`payment_pending` banner rendering, `?payment=`
      allowlist, and the real unconfigured submit → `/orders/…?placed=1&payment=payment_not_configured`
      → `Checkout.paymentNotConfigured` notice). Evidence comment `issuecomment-7375381731`.
      **Remaining honest debt:** the external hand-off to a *live* provider stays
      `Implemented (unverified)` until provider credentials are configured (deliberately gated
      until this client half shipped); the hop is covered by the planner contract + build.

> **AC-3 wording change (transparent):** the original criterion referred to a `test` payment adapter,
> but the repository has never had one. The deterministic path is "create the order and skip the
> outbound call", which is what C-3 now requires. This is a clarification of the intended behavior,
> not a relaxation: unconfigured environments still report `not_configured` and still support the
> E2E/integration journeys.

## Review revision (2026-12-03)

PR #23 review identified two blockers; both are addressed:

- **B1**: unconfigured checkout no longer throws before order creation. The order is recorded as
  `pending_payment`, no provider call is made, and `paymentStatus: "not_configured"` is returned.
  CI no longer exports fake provider keys.
- **B2**: a cancelled order is retried as a fresh attempt (`checkout_<hash>_r_<cancelledOrderId>`),
  and provider idempotency is scoped per order, so a definitive failure no longer dead-ends.

## Client-half implementation (2026-12-03)

The final AC (checkout page/client consumes `redirectUrl` and renders the translated
`Checkout.payment*` states) is implemented:

- `planCheckoutNavigation` + `CHECKOUT_FAILURE_TRANSLATION_KEYS` in
  `src/modules/payments/checkout.ts` resolve every `checkoutAction` outcome and thrown
  `CheckoutPaymentError` into one navigation decision — pure and unit-tested, mirroring the
  `planCheckoutReplay` pattern.
- `src/app/[locale]/checkout/page.tsx` redirects buyers with a configured provider to the provider
  `redirectUrl`; `payment_failed` / `payment_pending` / `payment_not_configured` re-render
  `/checkout?payment=<code>` with the translated banner (allowlisted codes only); a
  `session_created` result without a `redirectUrl` never claims a placed order.
- `src/app/[locale]/orders/[orderNumber]/page.tsx` renders the `Checkout.paymentNotConfigured`
  notice when landed on with `?payment=payment_not_configured` (the deterministic unconfigured flow).
- Tests: `tests/unit/checkout-navigation.test.ts` (planner branches + catalog key parity in both
  locales); `tests/e2e/checkout-payment-states.spec.ts` (failed/pending banner rendering, param
  allowlist, and the real unconfigured submit → order-page notice). CI runs without provider
  credentials, so the failed/pending *server-action hop* is covered by the planner unit tests and
  the banner rendering by E2E; the external-redirect hop is covered by the planner contract and
  the build, pending a credentialed environment.

## Verification
~~~bash
npm run typecheck
npx vitest run tests/unit/payments-outbound.test.ts
npm run test:integration
~~~

## Closure & issue sync (2026-12-03)

The implementation is **Done** (evidence above: PR #34 `96d5436` / client half, CI run
[47086218425](https://github.com/jtanori/com/actions/runs/47086218425), all six gates), but
GitHub **#6 is still open with the original pre-implementation body**. Closure plan:

1. **Sync this spec to #6** — `npx tsx scripts/sync-issue-plans.ts 6` (or `ISS-105`) once the
   sync tooling PR merges; the issue body then carries the Done record + evidence.
2. **Close #6** (sandbox token cannot close issues; run locally):
   ~~~bash
   gh issue close 6 --comment "Implemented: PR #23 (server half) + PR #34 (client half), CI run 47086218425 all six gates. Remaining honest debt (live-provider hand-off) is operational, tracked in the spec's AC notes — it requires provider credentials, not code."
   ~~~
3. **EPIC-010 dependency**: ISS-105 is the last open child of EPIC-010; closing #6 unblocks the
   epic's closure runbook (see `docs/planning/epics/EPIC-010-post-baseline-hardening.md`).

**Residual debt (deliberate, recorded in AC notes):** the external hand-off to a *live* provider
stays `Implemented (unverified)` until `STRIPE_SECRET_KEY` / `CONEKTA_PRIVATE_KEY` are configured
in a credentialed environment. This is an ops/credentials task, not an issue-blocking one; the
ISS-118 release gate's env-contract validator will check secret presence at release time.
