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

## Outbound payment intents

Adapters expose `createPaymentIntent(order, idempotencyKey)` using native `fetch` (no provider SDKs).
The input is a database-independent projection, `PaymentOrderInput`:

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | Internal order id; sent as provider metadata. |
| `orderNumber` | `string` | Human-readable order number; sent as provider metadata. |
| `totalInCents` | `number` | Integer minor units. |
| `currency` | `string` | ISO 4217 code. |
| `customerEmail` | `string \| null` (optional) | Used for Stripe `receipt_email` and Conekta `customer_info.email`. |
| `customerName` | `string \| null` (optional) | Conekta `customer_info.name`; defaults to `Customer`. |
| `items` | `PaymentOrderItem[]` (optional) | `{ title, unitPriceInCents, quantity }`; Conekta maps these to `line_items`. |

The result is a discriminated union:

- `{ status: "created", provider, externalId, clientSecret, redirectUrl, amountInCents, currency, providerStatus, raw }`
- `{ status: "not_configured", provider }`

Provider-specific semantics:

| Provider | `externalId` | `clientSecret` | `redirectUrl` |
|---|---|---|---|
| Stripe | PaymentIntent id (`pi_...`) | Stripe `client_secret` (may be `null`) | `null` |
| Conekta | Order id (`ord_...`) | `null` | Hosted checkout URL (`checkout.url`, may be `null`) |

The idempotency key is required and must be non-empty. A blank key throws a
`PaymentProviderError` with code `invalid_idempotency_key` before any network call.
Both adapters enforce a 30-second request timeout.

Failures are structured `PaymentProviderError` instances carrying `provider`, `code`,
`statusCode`, `retryable`, and `cause`:

- HTTP failures use `http_<status>` (for example `http_402`, `http_503`).
- Transport failures use `timeout` or `network_error`.
- Unparseable/malformed provider payloads use `invalid_response`.
- Invalid idempotency keys use `invalid_idempotency_key`.
- 4xx responses are non-retryable except `429`; `5xx`, `429`, timeout, and network errors are retryable.

Fail-closed rule: if `STRIPE_SECRET_KEY` or `CONEKTA_PRIVATE_KEY` is missing, the adapter returns
`not_configured` and makes no network call. A configured provider **never** falls back to the test
provider; transport, HTTP, and response-parsing failures throw instead.

Known limitation: amounts are passed through as minor units and assume 2-decimal currencies
(USD/MXN). Zero-decimal currencies such as JPY are not handled yet.

## What is missing (ISS-105)

Checkout does not call `PaymentService.createPaymentIntent` yet. ISS-105 remains open until checkout
persists the returned `externalId` / `clientSecret` / `redirectUrl` and the client uses that result to
complete payment.

## Tests

`tests/unit/payments-outbound.test.ts` (10), `tests/unit/payments.test.ts` (3),
`tests/integration/payments.test.ts` (2), `tests/integration/webhooks.test.ts` (2).
