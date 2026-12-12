# Domain: Payments & Webhook Ledger

Sources: `modules/payments/{stripe,conekta,service,checkout}.ts`, `app/actions/commerce.ts`,
`app/api/webhooks/{stripe,conekta}/route.ts`, `processed_webhook_events`, `payments` tables.

Payment-triggered emails use the shared email service: production selects Resend and local/CI uses Mailpit. See [EMAIL-PROVIDERS](../guides/EMAIL-PROVIDERS.md) for selection and fail-closed configuration.

## What is implemented

- HMAC-SHA256 signature generation/verification for Stripe and Conekta (webhook secrets from env;
  Conekta resolves `CONEKTA_WEBHOOK_SECRET` first with `CONEKTA_SECRET_KEY` as a legacy fallback,
  development defaults only when neither is set — ISS-122).
- Replay protection: each `(provider, event_id)` is recorded once in `processed_webhook_events`;
  duplicates are ignored.
- On successful payment: order status update, `payments` row update, inventory commit.
- On failed payment: order cancelled and reserved stock released.
- Checkout creates orders as `pending_payment`; webhooks are the source of truth.
- Purchase-time customizations (ISS-115): `PaymentOrderInput.items[].unitPriceInCents` comes from
  `order_items`, whose unit price is the variant base **plus server-computed option deltas**; the
  frozen per-item breakdown lives in `order_items.options_snapshot`. Providers never see raw
  client customization input.

## Cart currency preflight

The home grid's currency preference and the `Money` component are **not** transaction settings.
`modules/cart/service.ts` creates a guest cart without a currency (schema default `USD`), reads
line currencies from variants and sums minor units without FX. The drawer also formats in USD.
`modules/orders/service.ts` passes `cart.currency` into totals; `modules/checkout/service.ts`
passes the resulting order currency to payment adapters. A fresh MXN cart journey can therefore
show a different currency at subtotal than on the product. No payment need be attempted to see it.

**Do not release an affected catalog.** Confirm a single selling currency from product and drawer
through cart, checkout, stored order and provider sandbox. Exercise mixed additions and stale carts
before enabling non-USD sales. Never hide a mismatch by changing a label or by using the site's
locale as a currency. See the [Lite preflight](../planning/BUNE-RETAIL-STOREFRONT-PLAN.md#3-verification-and-rollout).

## Outbound payment sessions

Adapters expose `createPaymentSession(order, idempotencyKey)` using native `fetch` (no provider SDKs).
The input is a database-independent projection, `PaymentOrderInput`:

| Field           | Type                            | Notes                                                                       |
| --------------- | ------------------------------- | --------------------------------------------------------------------------- |
| `id`            | `string`                        | Internal order id; sent as provider metadata.                               |
| `orderNumber`   | `string`                        | Human-readable order number; sent as provider metadata.                     |
| `totalInCents`  | `number`                        | Integer minor units.                                                        |
| `currency`      | `string`                        | ISO 4217 code.                                                              |
| `customerEmail` | `string \| null` (optional)     | Stripe `customer_email`; Conekta `customer_info.email`.                     |
| `customerName`  | `string \| null` (optional)     | Conekta `customer_info.name`; defaults to `Customer`.                       |
| `items`         | `PaymentOrderItem[]` (optional) | `{ title, unitPriceInCents, quantity }`; maps to Stripe/Conekta line items. |
| `successUrl`    | `string` (optional)             | Provider-hosted return URL; required by Stripe.                             |
| `cancelUrl`     | `string` (optional)             | Provider-hosted cancel/failure URL; required by Stripe.                     |

The result is a discriminated union:

- `{ status: "created", provider, externalId, clientSecret, redirectUrl, amountInCents, currency, providerStatus, raw }`
- `{ status: "not_configured", provider }`

Provider-specific semantics:

| Provider | Session API                                 | `externalId`          | `clientSecret` | `redirectUrl`                        |
| -------- | ------------------------------------------- | --------------------- | -------------- | ------------------------------------ |
| Stripe   | Checkout Sessions (`/v1/checkout/sessions`) | Session id (`cs_...`) | `null`         | Hosted Checkout URL                  |
| Conekta  | Orders (`/orders`) with hosted checkout     | Order id (`ord_...`)  | `null`         | Hosted checkout URL (`checkout.url`) |

Both adapters require a non-empty idempotency key. A blank key throws a `PaymentProviderError` with
code `invalid_idempotency_key` before any network call. Both enforce a 30-second request timeout.

Checkout uses two different keys:

- **Order attempt key**: `checkout_<sha256(cartId + sorted cart item ids + quantities)>`. It identifies
  one checkout attempt. A cancelled attempt is not replayed forever: the next retry creates a fresh
  order keyed `checkout_<hash>_r_<cancelledOrderId>` (id-based, so concurrent retries converge on the
  same key and the UNIQUE constraint picks a winner).
- **Provider idempotency key**: `checkout_<orderId>`, scoped per order. Retrying a `pending_payment`
  order reuses its original Stripe session / Conekta order; a fresh order gets a fresh provider key,
  so an expired session from a cancelled order can never be replayed.

The cart is cleared only after a session exists (or after the deterministic unconfigured flow
completes). A definitive provider failure therefore leaves the cart retryable with the same contents.

## Persistence contract

`payments.external_id` is UNIQUE. Checkout and webhooks share one **update-or-insert by external_id**
path; neither performs a blind insert. The checkout-created session is stored with `status = "pending"`;
a later webhook updates the same row to `succeeded`, `failed`, or `refunded`. If a webhook lands before
checkout persistence, a later checkout write must not downgrade a terminal status.

`payments.payload` is the **only** place `clientSecret` and `redirectUrl` live. No schema columns are
added. The payload also keeps the provider status and raw session/webhook body.

## Checkout failure handling

### Unconfigured environments (AC-3)

When the selected provider has no API key, checkout keeps the deterministic legacy flow: the order is
created as `pending_payment`, **no provider request is made**, the cart is cleared, and the action
returns `{ redirectUrl: null, paymentStatus: "not_configured", provider }`. No test-provider fallback
exists; the order simply waits for an operator to configure payments or settle it out of band. A
production deployment is expected to configure `STRIPE_SECRET_KEY` or `CONEKTA_PRIVATE_KEY`; the
deterministic path exists for local development, `scripts/verify.sh`, and CI E2E.

### Configured provider failures

After an order is reserved:

- Non-retryable provider errors (definitive 4xx other than `429`) cancel the order and release the
  inventory reservation in one transaction. The conditional update only cancels a `pending_payment`
  order, so a webhook that settled the order first wins. The cart stays intact for a retry.
- Ambiguous outcomes (`timeout`, `network_error`, `5xx`, `429`) keep the order `pending_payment` and
  keep the reservation. The webhook or an idempotent retry settles the order; stock is never released
  on an ambiguous outcome.

### Retry semantics

A `cancelled` order is a failed attempt, not a settled checkout. Re-submitting the same cart creates a
new order attempt and a new provider session. `paid` and later statuses are settled and never create
another session. `pending_payment` replays reuse the per-order provider key, so the provider returns
the original session instead of duplicating it.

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

## Headless checkout (ADR-031)

`POST /api/v1/checkout` delegates to `src/modules/checkout/service.ts`, which carries the same
ISS-105 orchestration as the storefront action (order attempt/retry keys, deterministic
`not_configured` flow, definitive-failure compensation, ambiguous-pending retention, cart cleared
only after an outcome). The API returns only `orderNumber`, `redirectUrl`, `paymentStatus`,
`provider`, and a money-safe order summary; `payments.payload` (client secrets/redirect internals)
is never serialized. The storefront `checkoutAction` delegates to the same service, so the
orchestration exists in one place (ADR-031).

## ISS-105 status

Server half (PR #23): order → provider session → `payments.payload` → redirect/cancel URL.
Client half: every `checkoutAction` outcome and thrown `CheckoutPaymentError` resolves through
`planCheckoutNavigation` (`src/modules/payments/checkout.ts`) — a created provider session
redirects the buyer to the provider `redirectUrl`; `payment_failed` / `payment_pending` re-render
`/checkout` with the translated `Checkout.payment*` banner; the unconfigured deterministic flow
lands on the order confirmation with `?placed=1&payment=payment_not_configured` and renders the
`Checkout.paymentNotConfigured` notice. A `session_created` result without a `redirectUrl` is never
presented as a placed order.

## Tests

`tests/unit/payments-outbound.test.ts`, `tests/unit/payments.test.ts`,
`tests/integration/payments.test.ts`, `tests/integration/webhooks.test.ts`,
`tests/integration/payments-checkout.test.ts` (checkout-persist → webhook upsert, and
cancel → fresh order retry). Integration suites run in CI Gate 4; the checkout journey runs in Gate 6.

## Legal acceptance at checkout (ISS-126)

Both `checkoutAction` and `/api/v1/checkout` now require explicit terms/privacy
acceptance; API `acceptTerms` / `acceptPrivacy` are literal true and omission is 422. The shared `createCheckoutSession` validates acceptance and the order schema,
then resolves idempotency before consulting current legal readiness. Only a new
order resolves versions/time from the uncached DB, never client version fields.
Unknown/legal-unready live state rejects new orders before provider/stock side
effects (API 503). A settled replay still returns `already_settled`; an existing
pending replay uses its original acceptance/session even after legal becomes
unready. Cancelling/retrying or changing the cart creates a new gated order. Known demo remains deterministic with `demo:`-prefixed IDs.
`orderService.checkout` writes privacy/terms version and accepted-at in the order
transaction. Existing idempotent orders retain the first snapshot; cancelled
attempts that create a new order receive the new submit's snapshot. Nullable
legacy/internal columns do not weaken the two public transport guards. Booking
variants use the same path. Pricing, provider retry/compensation and cart-clearing
rules above are unchanged. See `docs/guides/LEGAL-COMPLIANCE.md`.

Webhook signature/payload validation failures return 400; unexpected processing failures return a generic 500 so providers can retry, without exposing internal error details.
