# Domain: Payments & Webhook Ledger

Sources: `modules/payments/{stripe,conekta,service}.ts`, `app/api/webhooks/{stripe,conekta}/route.ts`,
`processed_webhook_events`, `payments` tables.

## What is implemented

- HMAC-SHA256 signature generation/verification for Stripe and Conekta (webhook secrets from env,
  development defaults only when unset).
- Replay protection: each `(provider, event_id)` is recorded once in `processed_webhook_events`;
  duplicates are ignored.
- On successful payment: order status update, `payments` row, inventory commit.
- On failed payment: order cancelled and reserved stock released.
- Checkout creates orders as `pending_payment`; webhooks are the source of truth.

## What is missing (ISS-105)

No outbound payment-intent/session creation and no provider SDKs: adapters are verification-only today.
The `test` provider path must not be used to silently downgrade a configured real provider — configured
providers fail closed with a structured error (approved batch-7 rule).

## Tests

`tests/integration/payments.test.ts` (2), `tests/integration/webhooks.test.ts` (2).
