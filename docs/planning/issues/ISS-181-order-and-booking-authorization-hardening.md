# ISS-181: Order and booking authorization hardening

- **Issue**: ISS-181
- **Status**: Done (2026-12-06) — U-C02/U-C03 fixed: order pages assert ownership and order numbers are no longer enumerable. Shipped in PR #105 (merged 2026-12-06T07:00Z as `d677a6a`), which also carried ISS-180; the companion identity fix landed in PR #104.
- **Epic**: `EPIC-011` / account remediation block
- **Priority**: P0 — `security`, `orders`, `bookings`
- **Subsystem**: `src/app/[locale]/orders/[orderNumber]/page.tsx`, `src/modules/orders/service.ts`, `src/app/actions/booking.ts`, `src/modules/booking/service.ts`
- **Source**: `docs/planning/ACCOUNT-AUDIT.md` **U-C02**, **U-C03**
- **Depends on**: **ISS-180** (see Ordering)
- **GitHub**: to be created by `scripts/sync-issue-plans.ts`

## Problem

### U-C02 — The order page has no authentication at all

`orders/[orderNumber]/page.tsx` queries by order number and renders. Verified on
`main@85af9c9`: the file contains **zero** `getCurrentUser` calls.

Order numbers are `ORD-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`
(`orders/service.ts:18-22`): the timestamp is predictable to the second and the
suffix is 4 characters from `Math.random()` — not cryptographic. Enumeration is
feasible within a plausible search space.

The page renders items, prices, addresses and deliverable download buttons.

The API route does this correctly (`api/v1/account/orders/[orderNumber]/route.ts`):
404 for missing **and** not-yours, so it does not leak existence. The page
deviates from a contract the codebase already implements — this is a regression
in consistency, not an unsolved design question.

### U-C03 — Booking cancel/reschedule actions skip ownership

`customerCancelBookingAction` / `customerRescheduleBookingAction`
(`actions/booking.ts:60-93`) pass `userId` into `cancelBooking` /
`rescheduleBooking`, but those (`booking/service.ts:300-380`) only run
`validateBookingStatusTransition` on the *role* — they never compare
`booking.userId` to the caller. The API routes check ownership before calling
the same functions; the actions do not.

Booking numbers are `BK-YYYYMMDD-<6 hex>` — the date is predictable and the
space is 16M. Any customer can cancel or move anyone's session.

## Acceptance criteria

- **ACCT-AC-06**: An unauthenticated request for a non-guest order returns 404,
  not 403 and not the order (404-not-403 to avoid confirming existence).
- **ACCT-AC-07**: A signed-in non-owner gets 404 for someone else's order; the
  owner sees it; staff see it.
- **ACCT-AC-08**: A guest order is viewable with a valid guest proof (order
  number + matching email, or the existing order-page session token) and is
  **not** viewable without one.
- **ACCT-AC-09**: A customer cannot cancel or reschedule a booking belonging to
  another customer; the action returns the same "not found" shape rather than
  "forbidden".
- **ACCT-AC-10**: Staff and owner retain their existing override, asserted so the
  fix does not lock out support.
- **ACCT-AC-11**: New order numbers use `crypto.randomBytes` with a ≥8-character
  suffix; existing numbers remain valid and readable (no migration).

## Fix plan

1. **Order page**: resolve the caller, then authorize before the query result is
   rendered:
   - staff → allow;
   - otherwise require `order.userId === user.id`;
   - guest (`userId` null) → require the guest proof.
   Reuse the API route's logic rather than reimplementing it: extract the shared
   predicate into `modules/orders/authorization.ts` and have both the page and
   the route import it. Two call sites, one rule — the API route is the known-good
   implementation, so make it the source.
2. **Booking service**: move the ownership comparison *into*
   `cancelBooking`/`rescheduleBooking` (where the API route already relies on it
   being), not into the actions. Fixing it in the actions would leave the API
   path's guarantee accidental rather than enforced.
3. **Order numbers**: switch the suffix to `crypto.randomBytes(6).toString("hex")`
   (12 chars). Read path is unchanged, so no migration.
4. Add the regression tests below, including one that asserts the page and the
   route agree for the same input.

## Ordering

**ISS-180 must land first.** Until the web action persists `user_id`, every web
order has `userId = null`, and an ownership check would classify the buyer as a
guest and lock them out of their own order. Landing this first would be a
user-visible outage for signed-in buyers.

Sequence: ISS-180 → ISS-181 → ISS-167 (guest proof polish).

## Tests

- Integration: the authorization matrix (guest anonymous / guest with proof /
  owner / other user / staff) against **both** the page and the route.
- Integration: booking ownership for cancel and reschedule.
- Unit: number generator shape and entropy source.
- Regression: an order created before the change (null `user_id`) is still
  readable by a guest holding the proof.

## Risk

Medium. The guest path is the delicate part: tightening it too far breaks
post-purchase confirmation emails and the "contact us" flow that links to
`/orders/[n]`. The 404-not-403 rule must be applied consistently, or the
enumeration defence is undone by a distinguishable response code.

## Conflict note

Touches `orders/*` and `actions/booking.ts`. Does **not** touch the PDP,
catalog, theme, or deploy/drill files, so it is safe alongside the E2E fix and
PR #100. `C-03`/`C-04` (order state machine, status vocabulary) are ISS-175 and
must not be attempted in the same PR — they rewrite `updateOrderStatus`, which
this issue's authorization logic may call.

## References

- `docs/planning/ACCOUNT-AUDIT.md` U-C02, U-C03, Appendix A
- `src/app/api/v1/account/orders/[orderNumber]/route.ts` — known-good behaviour
- `src/modules/orders/service.ts:18-22` — number generation

## Implementation notes (2026-12-05)

### The guest proof is a signed cookie, not "order number + email"

The spec followed the audit's suggestion (order number plus the email the buyer
paid with). Implementing it exposed two problems:

1. **It is weak in the way that matters.** The email address is not a secret and
   the order number is guessable. Together they are two low-entropy facts; a
   forwarded receipt or a shared inbox is enough to read an order.
2. **It adds friction at the worst moment.** The buyer has just paid. A form
   asking them to retype their email on the page where they collect their
   download is a conversion cost for no security gain.

So checkout now sets `ORDER_PROOF_COOKIE`, an HMAC-SHA256 token over
`<orderId>.<issuedAt>` (`src/modules/orders/order-proof.ts`). It is
unguessable, needs no interaction, and is bound to the order **id** (a UUID,
not the enumerable number), so a token for one order cannot open another.
Verification is constant-time and rejects a token from the future. The cookie
accommodates several orders, bounded at 8.

This also kept the existing checkout E2E working unchanged — it waits for
`/orders/ORD-…` after paying, which a proof-required-with-a-form design would
have broken.

`ORDER_PROOF_SECRET` (falling back to `BETTER_AUTH_SECRET`) is required in
production and **fails closed** there rather than defaulting to a constant: a
forgeable proof is the same as no proof.

Because it fails closed, it is an *environment contract*, and Gate 6 is where
that contract gets paid: the E2E suite starts the production build, so the
checkout action needs the secret the first time it issues a guest proof. When
CI did not provide it, the action threw, the confirmation page rendered its
error boundary, and Playwright reported
`page.waitForURL: Timeout 20000ms exceeded` — a message about navigation that
said nothing about a missing secret, which cost four CI runs to attribute.
`ci.yml` now declares a CI-fixture value, both `.env` examples document it, and
`tests/unit/order-proof-env-guard.test.ts` asserts all three, so the next
missing provision fails in Gate 3 in milliseconds instead.

### The rule lives in one module, called by two transports

`src/modules/orders/authorization.ts` — `canAccessOrder(order, caller, guestProof)`.
The page and `api/v1/account/orders/[orderNumber]` both call it. The API route
was the known-good implementation; making it call the shared rule means the
page cannot drift from it again.

The API stays stricter than the page on purpose: it requires a session, so
staff/owner are the only non-owner callers that pass there.

### A fixture that relied on the hole

`tests/integration/booking-email.test.ts` rescheduled and cancelled a booking
with **no `userId`** while passing `role: "customer"` — it only worked because
ownership was never checked, which is exactly the behaviour U-C03 reports. The
fixture now owns its booking, and new cases assert the refusals, the shared
"Booking not found" message, and that staff are still exempt.

### Order-number entropy

`generateOrderNumber` used `Math.random().toString(36)` for a 4-character
suffix with a second-precision timestamp. Now `randomBytes(5)` hex, 8 chars.
Lookup is by exact value, so no migration and old numbers keep resolving.

### Residual, recorded rather than hidden

The proof is possession of a link, not authentication of a person. A buyer who
forwards their confirmation email forwards read access. That is the correct
threat model for a receipt page — the risk being mitigated is enumeration by a
stranger — but it should not be mistaken for more.

### Not done here

Order status vocabulary and the missing state machine (C-03/C-04) remain
ISS-175, deliberately: they rewrite `updateOrderStatus`, which this issue's
authorization logic sits adjacent to.

## Shipped (2026-12-06)

PR #105 (`fix: order identity, authorization, and order numbers`) closed U-C02 and
U-C03 from `docs/planning/ACCOUNT-AUDIT.md`. Order pages now assert ownership
server-side, and order numbers are no longer sequential/enumerable.

The `C-03`/`C-04` order lifecycle work named in §Not done here is untouched and
remains ISS-175, as this spec required.
