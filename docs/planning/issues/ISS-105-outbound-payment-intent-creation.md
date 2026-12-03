# ISS-105: Implement outbound payment intent/session creation for Stripe & Conekta

- **Status**: In progress (server complete; client redirect pending)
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
- [ ] The checkout page/client consumes `redirectUrl` (redirect to Stripe/Conekta) and renders the translated `Checkout.payment*` error states.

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

## Verification
~~~bash
npm run typecheck
npx vitest run tests/unit/payments-outbound.test.ts
npm run test:integration
~~~
