# ISS-181: Order and booking authorization hardening

- **Issue**: ISS-181
- **Status**: Ready (spec complete; verified against `main@85af9c9`)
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
