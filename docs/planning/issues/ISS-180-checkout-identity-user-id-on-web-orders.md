# ISS-180: Checkout identity — the web action never passes `userId`

- **Issue**: ISS-180
- **Status**: Ready (spec complete; verified against `main@85af9c9`)
- **Epic**: `EPIC-011` / account remediation block
- **Priority**: P0 — `orders`, `identity`, `data-integrity`
- **Subsystem**: `src/app/actions/commerce.ts`, `src/modules/checkout/service.ts`
- **Source**: `docs/planning/ACCOUNT-AUDIT.md` **U-C01**; canonical addendum **G-C06** in `docs/planning/GLOBAL-AUDIT.md`
- **GitHub**: to be created by `scripts/sync-issue-plans.ts`

## Problem

A signed-in buyer's web order is written with `user_id = NULL`.

`checkoutAction` (`actions/commerce.ts:131-141`) calls
`createCheckoutSession` with `cartId`, `guestEmail`, addresses, provider, locale
and `baseUrl` — but **not** `userId`. The service already accepts it
(`CheckoutSessionInput.userId`) and the headless route passes it correctly
(`api/v1/checkout/route.ts:28`: `userId: user?.id`).

Verified on `main@85af9c9`: `grep -c userId src/app/actions/commerce.ts` → `0`.

Consequences:

- the account panel's "My orders" is empty for a customer who checked out while
  signed in — `orders.user_id` is null, so nothing links;
- a signed-in buyer cannot use the order-page ownership check that ISS-181 is
  about to add, so **ISS-181 must not ship before this**, or every web order
  becomes unviewable by its own buyer;
- guest-vs-account conversion is unmeasurable;
- deliverables with `userId = null` are what make the deliverable-IDOR class
  (`S-03`) worse.

**This is the ordering constraint between the two issues.** ISS-180 first.

## Acceptance criteria

- **ACCT-AC-01**: A signed-in buyer's order is persisted with
  `user_id = <buyer id>`, asserted end-to-end (not by mocking the service).
- **ACCT-AC-02**: A guest checkout still writes `user_id = NULL` and still
  requires `guestEmail`.
- **ACCT-AC-03**: A signed-in buyer does **not** need `guestEmail` — the action
  currently requires an email regardless; assert whichever behaviour the service
  contract already defines, and document it if it differs.
- **ACCT-AC-04**: The web and headless paths produce identical `user_id`
  semantics for the same caller; a shared test asserts both.
- **ACCT-AC-05**: The identity is taken from the **session**, never from a form
  field. A form-supplied `userId` is ignored. (Without this the fix would
  introduce an impersonation hole — this AC exists specifically to prevent
  "helpfully" accepting `formData.get("userId")`.)

## Fix plan

Mechanical: add `userId: user?.id` to the `createCheckoutSession` call in
`actions/commerce.ts`, mirroring `api/v1/checkout/route.ts:28`. The action
already resolves the caller? — it does **not**; it must call `getCurrentUser()`
first. Insert that call immediately before constructing the input, and do not
call it anywhere earlier (the G-C05 consent read is deliberately hoisted and
must stay exactly once).

Then add the booking/guest equivalent check: `orders.service` stores `consent`
alongside `userId`; confirm nothing else in the insert path drops `userId`
(it is forwarded via `createOrder`).

## Ordering

| Step | Why |
|---|---|
| 1. ISS-180 (this) | orders gain a `user_id` |
| 2. ISS-181 (order-page auth) | ownership check now has something to compare against |
| 3. ISS-167 / ISS-127 C | guest proof by order number + email |

Shipping ISS-181 first would lock buyers out of their own orders. That is the
reason these are two issues with an explicit dependency rather than one.

## Tests

- Integration: signed-in checkout → `orders.user_id` set; guest → null.
- Integration: shared web/headless assertion (ACCT-AC-04).
- Unit: a form containing `userId` does not influence the persisted value.

## Risk

Low code risk, high data risk if applied to existing rows. **Do not backfill.**
Historical nulls are ambiguous (genuine guests vs unsigned web orders) and there
is no reliable join to attribute them. Document that pre-fix web orders stay
unlinked.

## References

- `docs/planning/ACCOUNT-AUDIT.md` U-C01, Appendix A
- `docs/planning/GLOBAL-AUDIT.md` **G-C06** (canonical addendum, 2026-12-05)
- `src/app/api/v1/checkout/route.ts:28` — the correct call
- `src/modules/checkout/service.ts:86` — the service contract
