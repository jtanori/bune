# Domain: Payments & Webhook Ledger

Sources: `modules/payments/{stripe,conekta,service,checkout}.ts`, `app/actions/commerce.ts`,
`app/api/webhooks/{stripe,conekta}/route.ts`, `processed_webhook_events`, `payments` tables.

## What is implemented

- HMAC-SHA256 signature generation/verification for Stripe and Conekta (webhook secrets from env,
  development defaults only when unset).
- Replay protection: each `(provider, event_id)` is recorded once in `processed_webhook_events`;
  duplicates are ignored.
- On successful payment: order status update, `payments` row update, inventory commit.
- On failed payment: order cancelled and reserved stock released.
- Checkout creates orders as `pending_payment`; webhooks are the source of truth.

## Outbound payment sessions

Adapters expose `createPaymentSession(order, idempotencyKey)` using native `fetch` (no provider SDKs).
The input is a database-independent projection, `PaymentOrderInput`:

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | Internal order id; sent as provider metadata. |
| `orderNumber` | `string` | Human-readable order number; sent as provider metadata. |
| `totalInCents` | `number` | Integer minor units. |
| `currency` | `string` | ISO 4217 code. |
| `customerEmail` | `string \| null` (optional) | Stripe `customer_email`; Conekta `customer_info.email`. |
| `customerName` | `string \| null` (optional) | Conekta `customer_info.name`; defaults to `Customer`. |
| `items` | `PaymentOrderItem[]` (optional) | `{ title, unitPriceInCents, quantity }`; maps to Stripe/Conekta line items. |
| `successUrl` | `string` (optional) | Provider-hosted return URL; required by Stripe. |
| `cancelUrl` | `string` (optional) | Provider-hosted cancel/failure URL; required by Stripe. |

The result is a discriminated union:

- `{ status: "created", provider, externalId, clientSecret, redirectUrl, amountInCents, currency, providerStatus, raw }`
- `{ status: "not_configured", provider }`

Provider-specific semantics:

| Provider | Session API | `externalId` | `clientSecret` | `redirectUrl` |
|---|---|---|---|---|
| Stripe | Checkout Sessions (`/v1/checkout/sessions`) | Session id (`cs_...`) | `null` | Hosted Checkout URL |
| Conekta | Orders (`/orders`) with hosted checkout | Order id (`ord_...`) | `null` | Hosted checkout URL (`checkout.url`) |

Both adapters require a non-empty idempotency key. A blank key throws a `PaymentProviderError` with
code `invalid_idempotency_key` before any network call. Both enforce a 30-second request timeout.

Checkout derives the idempotency key from cart state:
`checkout_<sha256(cartId + sorted cart item ids + quantities)>`. Retrying the same cart contents reuses
the order and provider request instead of creating duplicates.

## Persistence contract

`payments.external_id` is UNIQUE. Checkout and webhooks share one **update-or-insert by external_id**
path; neither performs a blind insert. The checkout-created session is stored with `status = "pending"`;
a later webhook updates the same row to `succeeded`, `failed`, or `refunded`. If a webhook lands before
checkout persistence, a later checkout write must not downgrade a terminal status.

`payments.payload` is the **only** place `clientSecret` and `redirectUrl` live. No schema columns are
added. The payload also keeps the provider status and raw session/webhook body.

## Checkout failure handling

Before creating an order or reserving stock, checkout verifies the selected provider is configured.
`not_configured` fails with a `CheckoutPaymentError` and does not mutate the database. No test-provider
fallback exists anywhere.

After an order is reserved:

- Non-retryable provider errors (definitive 4xx other than `429`) cancel the order and release the
  inventory reservation.
- Ambiguous outcomes (`timeout`, `network_error`, `5xx`, `429`) keep the order `pending_payment` and
  keep the reservation. The webhook or an idempotent retry settles the order; stock is never released
  on an ambiguous outcome.

Checkout errors use stable message keys for the UI:

- `Checkout.paymentNotConfigured`
- `Checkout.paymentFailed`
- `Checkout.paymentPending`

## Failure codes

Failures are structured `PaymentProviderError` instances carrying `provider`, `code`,
`statusCode`, `retryable`, and `cause`:

- HTTP failures use `http_<status>` (for example `http_402`, `http_503`).
- Transport failures use `timeout` or `network_error`.
- Unparseable/malformed provider payloads use `invalid_response`.
- Invalid idempotency keys use `invalid_idempotency_key`.
- Invalid Stripe session input uses `invalid_request`.
- 4xx responses are non-retryable except `429`; `5xx`, `429`, timeout, and network errors are retryable.

Fail-closed rule: if `STRIPE_SECRET_KEY` or `CONEKTA_PRIVATE_KEY` is missing, the adapter returns
`not_configured` and makes no network call. A configured provider **never** falls back to the test
provider; transport, HTTP, and response-parsing failures throw instead.

Known limitation: amounts are passed through as minor units and assume 2-decimal currencies
(USD/MXN). Zero-decimal currencies such as JPY are not handled yet.

## What is missing (ISS-105)

The server-side checkout wiring is implemented: order → provider session → `payments.payload` →
redirect/cancel URL. The checkout page/client does not consume `redirectUrl` yet, so ISS-105 remains
open until the client half redirects the buyer to Stripe/Conekta and shows the translated error state.

## Tests

`tests/unit/payments-outbound.test.ts`, `tests/unit/payments.test.ts`,
`tests/integration/payments.test.ts`, `tests/integration/webhooks.test.ts`,
`tests/integration/payments-checkout.test.ts` (checkout-then-webhook; written, not run in the
secondary lane).
