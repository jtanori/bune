# ISS-105: Implement outbound payment intent/session creation for Stripe & Conekta

- **Status**: Open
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
- [ ] Stripe adapter constructs and sends a valid `application/x-www-form-urlencoded` request to `https://api.stripe.com/v1/payment_intents` (or `/v1/checkout/sessions`) when `STRIPE_SECRET_KEY` is set.
- [ ] Conekta adapter constructs and sends a valid JSON request to `https://api.conekta.io/orders` when `CONEKTA_PRIVATE_KEY` is set.
- [ ] Unconfigured environments explicitly report `not_configured` and continue to support the `test` payment adapter in E2E/integration tests.
- [ ] Unit tests verify outbound request formatting, response parsing, and failure handling.

## Verification
~~~bash
npm run typecheck
npx vitest run tests/unit/payments-outbound.test.ts
npm run test:integration
~~~
