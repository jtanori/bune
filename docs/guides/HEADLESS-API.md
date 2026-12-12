# Headless API Guide (ISS-119 / ADR-031)

Commerce Starter exposes a versioned JSON API over the same domain services that power the
built-in storefront. External SPAs, mobile apps, and AI coding agents can use it without
Server Actions or third-party cookies.

- Contract: `GET /spec` (OpenAPI 3.1 JSON)
- Agent builder pack: `GET /spec/agent` (Markdown)
- Decision record: `docs/adr/ADR-031-headless-api-and-spec-contract.md`

## Configuration

| Variable                          | Default                 | Purpose                                                                                                                                                                                                                           |
| --------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CORS_ALLOWED_ORIGINS`            | empty                   | Comma-separated browser origins allowed to call `/api/v1` and `/spec`. Empty = **no `Origin` check at all**, not "same-origin only": no CORS headers are emitted, but sibling origins can still send state-changing requests.     |
| `COOKIE_DOMAIN`                   | unset                   | Optional shared cookie domain (e.g. `.mydomain.com`).                                                                                                                                                                             |
| `HEADLESS_STOREFRONT_ONLY`        | `false`                 | `true` serves only admin/login/API/spec; storefront pages return 404.                                                                                                                                                             |
| `SPEC_PUBLIC_ENABLED`             | `true`                  | Only the literal `false` turns on auth. `/spec*` then needs a signed-in **staff** user (admin or owner), via session cookie or Bearer token; other roles get `403`, anonymous `401`. Any other value, including blank, is public. |
| `NEXT_PUBLIC_APP_URL` / `APP_URL` | `http://localhost:3000` | Base URL used in the OpenAPI server entry and payment redirect URLs.                                                                                                                                                              |

`CORS_ALLOWED_ORIGINS` must contain absolute origins (scheme + host, optional port), no trailing
slash and no `*`. Example:

```bash
CORS_ALLOWED_ORIGINS=https://shop.example.com,https://www.example.com
```

The list is an exact, case-sensitive string match against the `Origin` header, so a
trailing slash or a different port never matches. With the list set, a mismatched
`Origin` gets `403 cors_origin_denied` on `/api/v1/*` and `/spec*`, including
`OPTIONS`. Include this deployment's own origin: same-origin `POST`s send an
`Origin` header too. A `null` origin (sandboxed iframe, `file://`) is denied. Every
preview origin must be listed separately if previews are used.

## Auth: Bearer first, cookie optional

```bash
# Register (returns a token and sets the storefront cookie)
curl -s http://localhost:3000/api/v1/auth/register \
  -H 'content-type: application/json' \
  -d '{"email":"buyer@example.com","password":"correct-horse-battery"}'

# Login (add "totpCode" when the account has MFA enabled)
curl -s http://localhost:3000/api/v1/auth/login \
  -H 'content-type: application/json' \
  -d '{"email":"buyer@example.com","password":"correct-horse-battery"}'
```

Use `Authorization: Bearer <token>` on every authenticated request. Tokens are opaque rows in
`sessions` with a 30-day expiry. `POST /api/v1/auth/logout` deletes the token.

## Cart: `X-Cart-Id`, never a required cookie

```bash
# Read/create a cart; capture data.cartId or the X-Cart-Id response header
curl -s http://localhost:3000/api/v1/cart \
  -H "Authorization: Bearer $TOKEN"

# Add an item
curl -s http://localhost:3000/api/v1/cart \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Cart-Id: $CART_ID" \
  -H 'content-type: application/json' \
  -d '{"variantId":"<variant-uuid>","quantity":1}'
```

- `PATCH /api/v1/cart` — `{ itemId, quantity }`
- `DELETE /api/v1/cart` — `{ itemId }`, or `{ clear: true }`
- `selectedOptions` (ISS-115) accepts option-id references only; labels and price deltas are
  resolved server-side.

## Booking: slots → hold → checkout

```bash
curl -s "http://localhost:3000/api/v1/booking/slots?variantId=<variant-uuid>&start=2026-12-10T00:00:00Z&end=2026-12-17T00:00:00Z"
curl -s http://localhost:3000/api/v1/booking/reserve \
  -H "Authorization: Bearer $TOKEN" \
  -H 'content-type: application/json' \
  -d '{"variantId":"<variant-uuid>","scheduledStartAt":"2026-12-10T15:00:00Z","scheduledEndAt":"2026-12-10T15:30:00Z"}'
```

`reserve` creates a 15-minute `pending` hold for the authenticated customer.

## Checkout

```bash
curl -s http://localhost:3000/api/v1/checkout \
  -H "Authorization: Bearer $TOKEN" \
  -H "X-Cart-Id: $CART_ID" \
  -H 'content-type: application/json' \
  -d '{"shippingAddress":{"fullName":"Ada Lovelace","line1":"1 Analytical Way","city":"Austin","state":"TX","postalCode":"78701","country":"US"},"paymentProvider":"stripe","acceptTerms":true,"acceptPrivacy":true}'
```

ISS-126 intentionally adds required `acceptTerms: true` and `acceptPrivacy: true`.
Show unchecked controls and the correct locale's reviewed legal links; send the
booleans only after the customer accepts. Missing/false/nonboolean acceptance
returns `422 consent_required`. The shared server checkout resolves the current
policy versions/time only for a new order; never supply or hardcode them in the
client. Accepted product/booking orders store the snapshot. Settled replay still
returns `already_settled` even if legal later becomes unready; pending replay keeps
its original consent/session. Both literal acceptances and order-input validation
remain mandatory. Cancelled retries/changed carts creating new orders are gated.
Keep policy links outside checkbox labels so reading does not imply acceptance.

`503 legal_unavailable` means legal data is unreadable/unknown or live readiness
is blocked for a new order. It creates no order or inventory reservation. For local setup, run
`npm run db:seed:legal` after migrations: explicitly known demo remains usable,
but versions are marked `demo:` and are not reviewed live consent. See
[Legal compliance](LEGAL-COMPLIANCE.md) for owner review and production readiness.

| `paymentStatus`   | Meaning                                                                    |
| ----------------- | -------------------------------------------------------------------------- |
| `session_created` | Provider session exists; redirect to `redirectUrl`.                        |
| `not_configured`  | No provider keys configured; order is `pending_payment`, no payment taken. |
| `already_settled` | Order was already paid/settled.                                            |

Definitive provider failures return `402` and cancel/release stock. Ambiguous failures return
`409` and keep the order `pending_payment`. The cart is cleared only after an outcome. Provider
payloads/client secrets are never returned.

## Account and admin

- Account: `GET /api/v1/account/orders`, `/account/orders/{orderNumber}`,
  `/account/bookings`, `POST .../cancel|reschedule`,
  `GET /account/deliverables/{id}/download`.
- Admin: orders list/detail/fulfill/cancel, products CRUD (DELETE = archive), inventory adjust,
  booking sessions list/status/reassign, and
  `POST /api/v1/admin/products/{id}/prompts?locale=en|es-MX` for the five deterministic ISS-116
  marketing drafts (no persistence, no LLM call).

Collaborators receive assigned orders only with **no monetary fields**. Product, inventory, and
reassignment endpoints require admin capabilities and return `403` otherwise. Account resources
verify ownership and return `404` for non-owned identifiers.

## Newsletter and contact

```bash
curl -s http://localhost:3000/api/v1/newsletter \
  -H 'content-type: application/json' \
  -d '{"email":"subscriber@example.com","source":"footer"}'

curl -s http://localhost:3000/api/v1/contact \
  -H 'content-type: application/json' \
  -d '{"name":"Ada","email":"ada@example.com","message":"Hello"}'
```

Newsletter signup is idempotent: a new address returns `201 { status: "subscribed" }`, a repeat
(case-insensitive) returns `200 { status: "duplicate" }`, and invalid emails return `400`.
The optional `website` field is a honeypot dropped silently. Contact delivery is best-effort via
the configured mail transport.

## CORS behavior

- Allowlisted origin → reflected `Access-Control-Allow-Origin`, credentials allowed,
  `Vary: Origin`, `X-Cart-Id` exposed.
- Non-allowlisted origin (when an allowlist is set) → `403` with `Vary: Origin`.
- No `Origin` header (curl/server-to-server) → passes through.
- `OPTIONS` preflight → `204` with allowed methods/headers.
- `*` is never emitted with credentials.

## Headless deployment (`api.mydomain.com`)

Set:

```bash
HEADLESS_STOREFRONT_ONLY=true
SPEC_PUBLIC_ENABLED=false          # optional: require a signed-in staff user for /spec
CORS_ALLOWED_ORIGINS=https://shop.example.com
NEXT_PUBLIC_APP_URL=https://api.mydomain.com
```

The built-in admin remains available at `https://api.mydomain.com/en/admin`; storefront pages
return `404`. Point external clients at `https://api.mydomain.com/spec`.

## Deferred endpoints

None. The full ISS-119 surface is shipped, including newsletter signup and the admin product
prompt drafts.

## Troubleshooting

| Symptom                   | Check                                                                           |
| ------------------------- | ------------------------------------------------------------------------------- |
| Browser preflight fails   | Origin is in `CORS_ALLOWED_ORIGINS` exactly (scheme + host, no trailing slash). |
| `401 unauthorized`        | Bearer token expired/logged out; call `/auth/login` again.                      |
| `404` on storefront pages | `HEADLESS_STOREFRONT_ONLY=true`; use the admin/API/spec paths.                  |
| `402 payment_failed`      | Definitive provider rejection; the order was cancelled and stock released.      |
| `409 payment_pending`     | Ambiguous provider outcome; retry or wait for the webhook.                      |
| `422 consent_required`    | Present both legal controls and send literal true booleans after acceptance.    |
| `503 legal_unavailable`   | Owner legal readiness/DB availability; do not bypass consent or invent demo.    |
| `/spec` returns `401`     | `SPEC_PUBLIC_ENABLED=false`; send a staff Bearer token or a session cookie.     |
| `/spec` returns `403`     | Signed in as a `customer` or `collaborator`; `/spec*` requires `admin`/`owner`. |
