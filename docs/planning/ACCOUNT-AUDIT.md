# User Panel Audit — Customer Account (`/account` + everything a logged-in user touches)

**Date:** 2026-12-05
**Branch audited:** `arena/1789fed8-com` (from `main` @ `d9432ab`)
**Scope:** the customer panel and its entry/exit points — `/login`, `/register`,
`/account` (5 tabs), `/orders/[orderNumber]`, the header account popover,
checkout/cart/booking as a logged-in user, `actions/{auth,portal,booking,
deliverables}.ts`, `/api/v1/account/**` + `/api/v1/auth/**` parity, and the
`Account` / `Auth` / `orders` i18n namespaces.
**Companion:** `docs/planning/DASHBOARD-AUDIT.md` (admin/collaborator side).
Findings already covered there (MFA secret leak, password change, deliverable
IDOR, `SELECT *` on users) are cross-referenced, not repeated in full.
**Method:** static code review only. Every finding cites file + line evidence.
**Status:** `Implemented (unverified)` — audit only, no code changed.

---

## 0. Executive summary

The customer panel is **thinner and more broken than the admin dashboard**.
The admin side at least shows data; the customer side mostly *cannot* show
data, because of one architectural break that invalidates the whole panel:

> **Web checkout never sets `orders.userId`.** `checkoutAction`
> (`actions/commerce.ts:116-131`) only passes `guestEmail` from the form —
> even for a logged-in user. The headless API does it correctly
> (`api/v1/checkout/route.ts` passes `userId: user?.id`). So every storefront
> order is a *guest* order, and `/account` — which queries
> `orders.userId = sessionUser.id` — is **empty by construction** for web
> users. The same break hides guest bookings and guest deliverables.

Around that core break:

| Verdict | Count |
|---|---|
| Critical (panel empty / IDOR / enumeration) | 5 |
| High security / leak / integrity | 8 |
| Medium incoherences / anti-patterns | 12 |
| Pages with no error feedback at all | 2 (login, register) |
| Dead code: actions/components with no UI caller | 3 |
| Hardcoded (untranslated) strings in panel surfaces | ~20 sites |

**The five things that most block real use:**

1. **Account order history is always empty** (guest-checkout break above).
   Customers buy, log in, and see "You have not placed any orders yet."
2. **`/orders/[orderNumber]` has no authentication at all**, and order numbers
   are `ORD-<base36 timestamp>-<4-char Math.random suffix>` — predictable
   timestamp + ~1.6M suffix space. Anyone can enumerate other customers'
   orders (items, totals, deliverable downloads).
3. **Booking cancel/reschedule server actions never check ownership.**
   `cancelBooking`/`rescheduleBooking` accept `userId` but ignore it; the API
   routes check ownership, the actions don't. Any logged-in user can cancel
   anyone's booking by number (`BK-YYYYMMDD-XXXXXX`, date is predictable).
4. **Login and register never display errors.** Actions redirect with
   `?error=…`; the pages never read `searchParams`. A failed login is a
   silent form reset. There is also **no password reset flow at all** — a
   locked-out customer has no self-service recovery.
5. **The panel has no profile.** No name, no phone, no address book, no
   preferences, no consent history. Checkout therefore prefills fake demo
   data (`customer@example.com`, `Jane Doe`, `123 Commerce Way`) even for
   logged-in users, and every order re-asks for everything.

---

## 1. Inventory map — what a logged-in user actually gets

| # | Surface | File | Auth |
|---|---|---|---|
| 1 | `/login` | `[locale]/login/page.tsx` | public |
| 2 | `/register` | `[locale]/register/page.tsx` | public |
| 3 | `/account?tab=overview` | `[locale]/account/page.tsx` | session |
| 4 | `/account?tab=sessions` | same | session |
| 5 | `/account?tab=orders` | same | session |
| 6 | `/account?tab=deliverables` | same | session |
| 7 | `/account?tab=security` | same | session |
| 8 | `/orders/[orderNumber]` (confirmation + detail) | `[locale]/orders/[orderNumber]/page.tsx` | **none** |
| 9 | Header account popover (My Account / Admin / Help / Sign Out) | `components/account/account-popover.tsx` | session |
| 10 | Checkout as logged-in user | `[locale]/checkout/page.tsx` + `actions/commerce.ts` | session ignored |
| 11 | Cart as logged-in user | `[locale]/cart/page.tsx` + `CartDrawer` | guest cookie only |
| 12 | Booking picker (PDP) as logged-in user | `components/pdp/booking-slot-picker.tsx` | session required to reserve |
| 13 | `/owner-setup` (edge: signed-in non-owner) | `[locale]/owner-setup/page.tsx` | session |
| 14 | API: `/api/v1/account/orders`, `/orders/[n]`, `/bookings`, `/bookings/[n]/cancel|reschedule`, `/deliverables/[id]/download`, `/api/v1/auth/*` | `src/app/api/v1/**` | Bearer or cookie |

**What the schema has but the panel cannot show/edit:** `users` has only
`email/role/isActive/mfa*` — no name, phone, locale, timezone, or marketing
opt-in columns. `order_addresses` snapshots exist per order but there is no
address book. `sessions` rows exist but there is no session list. There is no
`password_resets`, `email_verifications`, `addresses`, `preferences`,
`wishlists`, or `reviews` table at all.

---

## 2. Cross-cutting findings

Severity **C**ritical / **H**igh / **M**edium / **L**ow. Effort **S/M/L** as in
the dashboard audit.

### 2.1 Critical — panel broken or IDOR

**U-C01 · Web checkout drops the logged-in identity (C).**
`checkoutAction` builds `createCheckoutSession({ cartId, guestEmail: email, … })`
with **no `userId`** (`actions/commerce.ts:116-131`). `createCheckoutSession`
passes `userId: input.userId` through (`checkout/service.ts:111`), so web
orders get `userId = null, guestEmail = <typed email>`. Consequences:
(a) `/account` orders tab is empty for web users; (b) the typed email can be
*anyone's* email — a logged-in user can create orders under another person's
email, invisible to that person; (c) API and web diverge (API passes
`userId: user?.id`). **Fix (S):** resolve `getCurrentUser()` in
`checkoutAction`, pass `userId`, and when logged in, lock the email field to
the account email (or validate it matches).

> **Addendum (2026-12-05, post-merge re-verification on `8df2149`).** PR #72
> made `createCheckoutSession` the *only* checkout path (`checkoutAction` no
> longer keeps its own copy of the flow) and added the consent snapshot to
> `orders`. `checkoutAction` still passes **no `userId`**, so this finding is
> unchanged and now affects the single shared path rather than one of two
> copies — see `GLOBAL-AUDIT.md` §16.3 **G-C06**. The fix is now smaller than
> originally scoped: `createCheckoutSession` already accepts and forwards
> `userId` (the API route passes it correctly), so the change is confined to
> `actions/commerce.ts`.

**U-C02 · Order page has no auth check + enumerable order numbers (C).**
`orders/[orderNumber]/page.tsx` does `db.select().from(orders).where(
eq(orders.orderNumber, orderNumber))` and renders — no `getCurrentUser()`,
no ownership check, no guest proof. Order numbers are
`ORD-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,6)}`
(`orders/service.ts:18-22`): timestamp is predictable to the second, suffix
is 4 chars from `Math.random()` (not crypto). Combined, enumeration is
feasible. The API route does this correctly (404 for missing *and* not-yours,
`api/v1/account/orders/[orderNumber]/route.ts`) — the page doesn't.
**Fix (M):** require session + ownership (`order.userId === user.id` or staff),
or a guest proof (order number + email match, or a signed token from the
confirmation email); switch to `crypto.randomBytes` suffix (≥ 8 chars) for
new orders; keep 404-not-403 to avoid probing.

> **Spec:** **ISS-181**. **Ordering constraint (2026-12-05):** U-C01
> (**ISS-180**) must land first. Until the web checkout action persists
> `user_id`, every web order is written with `user_id = NULL`, so an ownership
> check would classify the buyer as a guest and lock them out of their own
> order. Landing U-C02 before U-C01 is a user-visible outage, not a hardening.

**U-C03 · Booking cancel/reschedule actions skip ownership (C).**
`customerCancelBookingAction` / `customerRescheduleBookingAction`
(`actions/booking.ts:60-93`) pass `userId` to `cancelBooking` /
`rescheduleBooking`, but those functions (`booking/service.ts:300-380`) only
run `validateBookingStatusTransition` on the *role* — they never compare
`booking.userId` to the caller. The API routes check ownership before calling
the same functions; the actions don't. Booking numbers are
`BK-YYYYMMDD-<6 hex>` (date predictable, 16M space). Any customer can cancel
or move anyone's session. **Fix (S):** ownership check inside the service
functions (defence in depth — both callers benefit), not just at the route.

**U-C04 · Login/register errors are never rendered (C, usability).**
`loginAction`/`registerAction` redirect to `?error=missing_fields |
invalid_credentials | invalid_totp | invalid_input | email_taken`, but
neither page reads `searchParams` — the user sees the same blank form with no
message. Combined with no password reset (U-H04), a typo'd password looks
identical to a locked account. **Fix (S):** read `error`, render an i18n
`role="alert"` banner, preserve the email field.

**U-C05 · Guest history is invisible after registration (C, data loss feel).**
A guest checks out (`guestEmail`), then registers with the same email. Nothing
claims the guest orders/bookings/deliverables: `/account` queries by `userId`
only, and there is no "claim my orders" flow. The customer *did* buy — the
panel says they didn't. **Fix (M):** on registration (and on login when the
account email matches guest rows), offer/perform a claim: link
`orders.userId` / `bookings.userId` / `deliverables.userId` where
`guestEmail`/`customerEmail` matches, with a confirmation banner ("We found
2 orders under this email — claim them?").

### 2.2 Security & leaks

**U-S01 · No login/register rate limiting (H).**
Only the owner-claim route has a limiter (`owner-claim-rate-limit.ts`).
`loginAction`, `registerAction`, and the API auth routes have none — unlimited
credential stuffing and account-enumeration via register (`email_taken` is
distinct). `authenticateUserCredentials` also returns early when the user
doesn't exist (no dummy hash compare) — a timing oracle. **Fix (M):** shared
fixed-window limiter (the `rate_limit_buckets` table planned in ISS-127) keyed
by IP + email; dummy scrypt compare on missing user.

> **Addendum (2026-12-05, GLOBAL-AUDIT G-A02):** ADR-023 explicitly decided
> "rate-limiting on sensitive auth routes" — this gap is a
> decided-but-unbuilt control, not an oversight. Canonical finding remains
> here (U-S01); see `GLOBAL-AUDIT.md` §1.

**U-S02 · No password reset, no email verification (H).**
There is no `forgot password` page, no reset token table, no verification
email. A customer who forgets their password is permanently locked out
(admin SQL is the only recovery). Registration also never verifies the email
— anyone can register anyone's email and receive order confirmations for it.
**Fix (L):** `password_resets` (hashed token, 1h expiry, single-use) +
reset email via the email service; optional email verification before first
checkout (or at minimum a "verify" banner in the account).

**U-S03 · Session management is invisible (H).**
30-day fixed session, no "remember me", no sliding refresh, no session list,
no "sign out everywhere", no login history. Password change doesn't revoke
other sessions (dashboard audit S-04). A customer cannot see or kill a stolen
session. **Fix (M):** `/account?tab=security` session list (device/IP/created/
last-seen — needs `sessions` metadata columns), per-session + all-other
revoke, revoke-on-password-change.

**U-S04 · TOTP replay + weak enrollment (H).** Already detailed in dashboard
audit S-01/S-02 (secret rendered forever, no verification step, hex secret
unscannable, disable without re-auth). From the customer side: the login page
always shows the TOTP field (even for non-MFA users), and a stolen code is
valid for its whole ~90s window (no replay cache — documented in
`SECURITY.md`). **Fix (M):** as dashboard S-01/S-02, plus single-use code
cache and conditional TOTP field (show only when the account has MFA — needs
a two-step login: email+password first, then TOTP).

**U-S05 · `SELECT *` on own user row + full order rows (M).**
`account/page.tsx:29` pulls `passwordHash`/`mfaSecret` (S-05 in dashboard
audit); orders/deliverables/bookings are also `SELECT *` (includes `metadata`
JSONB, `payload`-adjacent fields). Project columns. **Fix (S).**

**U-S06 · Deliverable download inherits the dashboard IDOR (H).**
`DeliverableDownloadButton` (used in both `/account` and `/orders/[n]`) calls
`getDeliverableDownloadUrlAction`, which allows unauthenticated download of
any guest deliverable by ID (dashboard S-03). From the customer side this
means: the order page's download buttons are effectively public links for
guest orders. **Fix (S):** same as dashboard S-03, plus the button should
`window.open` only after success (popup blockers) — use an `<a href>` swap
like the admin `PresignedLinkButton`.

**U-S07 · Logout loses locale; no CSRF-visible token needed but GET-adjacent risk is low (L).**
`logoutAction` reads `locale` from FormData (default `en`), but neither the
account page nor the popover logout form includes a `locale` hidden field —
logout from `es-MX` always lands on `/en/`. **Fix (S):** add the hidden field
(or derive locale server-side via `getLocale()`).

**U-S08 · Register masks all errors as `email_taken` (M).**
`registerAction` catches *any* error from `registerCustomerAccount` and
redirects `?error=email_taken` — DB outages and validation failures present
as "email taken". Also `REGISTRATION_ROLES` in `identity/service.ts` includes
`"admin"` (a typed caller could self-register as admin via that service),
while the web action hardcodes `customer` — divergent paths, one of them
dangerous if reused. **Fix (S):** remove `"admin"` from `REGISTRATION_ROLES`;
map only the duplicate-email error to `email_taken`, rethrow the rest.

### 2.3 Data integrity & anti-patterns

**U-D01 · Cart is guest-only even when logged in; merge is dead code (H).**
Cart page/drawer always use the `commerce_guest_session` cookie
(`cart/page.tsx`, `actions/commerce.ts:getOrCreateSessionId`). `cartService.
mergeGuestCart` exists but is called **nowhere** in production code (only in
`tests/integration/cart.test.ts`). Login does not merge, checkout does not
use the user cart (`getOrCreateUserCart` is also unused in the web flow).
Result: a logged-in user's cart is still a guest cart, and their "user cart"
(if ever created via API) is a separate, invisible cart. **Fix (M):** on
login, merge guest → user cart; make web cart resolution prefer the user cart
when authenticated.

**U-D02 · `CustomerSessionActions` and reschedule action are dead code (M).**
The component (`components/booking/customer-session-actions.tsx`) with
cancel + join is imported **nowhere**; `customerRescheduleBookingAction` has
no UI caller. The account sessions tab re-implements join links inline and
offers **no cancel at all** — despite PAGES_SPEC §4.1 promising *"self-serve
Cancel (enforcing the 24-hour cutoff)"*. The component itself is also broken:
hardcoded English (`confirm()`, `alert()`, "Join Meeting", "Cancelled"),
`confirm`/`alert` dialogs, and it only shows join for `confirmed` (pending
bookings get no join, no explanation). **Fix (M):** wire the component (or a
rewrite) into the sessions tab; add reschedule UI (slot picker) or remove the
dead action.

**U-D03 · Booking reschedule doesn't re-validate the slot (H).**
`rescheduleBooking` updates `scheduledStartAt/EndAt` with **no availability
check** — no collaborator availability, no conflict check, no duration/buffer
validation, no Jitsi regeneration. A customer (or the IDOR in U-C03) can move
a session to 3am or onto another customer's slot. The API route validates
`end > start` only. **Fix (M):** reuse `getAvailableSlotsForVariant` /
slot-locking from the reserve path; regenerate meeting details; keep the
24h cutoff (currently reschedule has *no* cutoff check — only cancel does).

**U-D04 · Cancel overwrites customer notes (M).**
`cancelBooking` sets `customerNotes = "Cancellation reason: …"`, destroying
the customer's original booking notes. **Fix (S):** store the reason in
`cancelReason` (column exists!) and append to notes, never overwrite.

**U-D05 · Account loads everything, renders counts (M, perf).**
Three unbounded `SELECT *` queries (orders, deliverables, bookings) on every
tab visit — even the overview tab, which only needs counts. No pagination,
no search, no date display on orders. **Fix (S):** `COUNT(*)` for overview;
paginated, projected queries per tab.

**U-D06 · Invalid tab renders a blank page (M).**
`?tab=anything-else` matches no section — header + tab bar render, content
area is empty, no message, no redirect. **Fix (S):** allowlist tabs, fallback
to `overview` (or 404).

**U-D07 · Overview counts are misleading (M).**
Counts include cancelled orders, completed/no-show sessions, and all-time
totals with no context ("3 orders" — of which 2 cancelled?). No next session,
no recent orders, no "action needed" (pending payment, deliverable ready).
**Fix (S):** next-session card, recent-orders list, pending-payment alert.

**U-D08 · Checkout prefills demo data for everyone (M).**
`checkout/page.tsx` hardcodes `defaultValue="customer@example.com"`,
`"Jane Doe"`, `"123 Commerce Way"`, `"Mexico City"`, `"06600"`, `"MX"` —
including for logged-in users. No account prefill exists because there is no
profile/address book (U-C05's sibling). **Fix (M):** prefill from the
account (once a profile exists); never ship demo defaults to production
users — empty fields with placeholders instead.

### 2.4 i18n holes (panel-specific)

Key parity holds (466/466), but the panel namespaces are tiny and incomplete:
`Account` has 18 keys, `orders` has 5. Missing entirely: order date/status
labels, session timezone/cutoff messaging, deliverable metadata, password/MFA
errors and enrollment steps, profile/address/preference copy, consent copy,
empty-state CTAs, pagination. Hardcoded strings:

| File | Hardcoded |
|---|---|
| `orders/[orderNumber]/page.tsx:121-137` | `Subtotal`, `Tax`, `Shipping`, `Total` (English in both locales) |
| `orders/[orderNumber]/download-button.tsx` | `Download File`, `Generating...`, `Failed to download` |
| `account/page.tsx` | `Secret:`, `Status:`; status values raw (`pending_payment`, `no_show`…) |
| `account-popover.tsx:55` | `aria-label="Account menu"` |
| `customer-session-actions.tsx` | `confirm()`/`alert()` text, `Join Meeting`, `Cancel`, `Cancelled`, `Cancelling...` |
| `booking-slot-picker.tsx` | `Select Session Time`, `Times displayed in UTC`, `Loading available slots...`, `No available sessions…`, `Could not reserve slot.` |
| `checkout/page.tsx` | `Order Subtotal:` |
| `cart/page.tsx` | `Update` button |
| `owner-setup/page.tsx` | Entire page copy in English (no namespace at all) |

Systemic: sessions use `toUTCString()` (English + UTC, ignores locale and
customer TZ — a Mexico City customer sees 6-hours-off times); order page
status badge is always emerald regardless of status; `orders.confirmed`
("Order Confirmed") is the title even for cancelled/pending orders.

### 2.5 Usability & accessibility (panel-specific)

- **No error/success feedback anywhere in the panel.** Password change is
  silent (dashboard S-04); MFA toggle is silent; login/register errors are
  invisible (U-C04); booking cancel uses `alert()`. No toasts, no inline
  errors, no `loading`/`error` boundaries under `account/` or `orders/`.
- **No password visibility toggle, no confirm-password field** on register or
  change; no strength meter (policy is just "≥ 8 chars").
- **TOTP field always visible** on login, even for non-MFA accounts.
- **Popover a11y:** no `aria-expanded`/`aria-haspopup`, no Escape-to-close,
  no focus management; trigger `aria-label` hardcoded English.
- **Header locale switcher loses the current path** (`href={`/${otherLocale}`}`
  → other-locale home, not the same page). Mobile menu labels come from
  `storeConfig` (untranslated English) while desktop uses `t()` — same menu,
  two languages.
- **Order page:** no shipping address, no payment status/provider, no
  tracking, no invoice download, no "need help with this order?" link, no
  reorder. The customer cannot answer "where is my order?" from the panel.
- **Sessions tab:** no upcoming/past split (sorted newest-first mixes past
  and future), no collaborator name, no customer notes, no reschedule, no
  cancel, no "add to calendar", no reminder status. Join links show even for
  cancelled/completed sessions.
- **Orders tab:** no date, no item count, no status badge (plain text), no
  search/filter/pagination.
- **Deliverables tab:** no date, no size, no order link, no "generating"
  state (a paid digital order whose PDF is still generating shows *nothing*
  — the customer thinks it failed).

---

## 3. Per-page evaluation

### 3.1 `/login`

**Works:** Clean form, `autoComplete` correct, TOTP field present, staff →
`/admin` redirect, session cookie flags correct (`httpOnly`, `lax`,
`Secure` in prod).

**Issues:** U-C04 (no error display), U-S01 (no rate limit), U-S02 (no reset
link), U-S04 (TOTP always shown, no two-step), no `next` handling (deep
links lost — `owner-setup` sends `?next=` that login ignores), no show/hide
password, no "remember me", customers land on `/` not `/account`.

**Quick wins:**
- P0 [S] Error banner from `?error=` + preserve email; add "Forgot password?"
  link (even if it lands on a "coming soon" until U-S02 ships — better than
  nothing? No: ship the reset flow, see Sprint 0).
- P0 [S] Honour `next` (allowlisted to same-locale paths) after login.
- P1 [S] Two-step TOTP (show field only when needed); show/hide password;
  remember-me checkbox (30d vs 90d session).
- P1 [M] Rate limiting + dummy-hash timing fix (U-S01).
- P2 [S] Redirect customers to `/account` (or their `next`), staff to `/admin`.

### 3.2 `/register`

**Works:** Minimal form, `autoComplete="new-password"`, duplicate-email
handling exists server-side.

**Issues:** U-C04 (errors invisible), U-S01/U-S02 (no rate limit, no email
verification), no confirm-password, no terms/privacy consent (ISS-126 will
require it — plan for it now), no name field (schema has none — the account
can never greet the user by name), U-S08 (all errors → `email_taken`),
no guest-order claim (U-C05), no post-register onboarding (no "complete your
profile", no newsletter opt-in).

**Quick wins:**
- P0 [S] Error banner; fix error mapping (U-S08).
- P1 [M] Confirm-password + strength meter; name field (needs `users.name`
  column — add it now, it unblocks greeting, checkout prefill, booking
  `customerName`).
- P1 [M] Guest-order claim banner (U-C05); newsletter opt-in checkbox with
  consent version (ISS-127 contract).
- P2 [S] Terms/privacy checkbox placeholder wired for ISS-126 versions.

### 3.3 `/account?tab=overview`

**Works:** Three count cards; header shows email + role; admin link for staff.

**Issues:** U-D05/U-D07 (unbounded loads, misleading counts); no next
session, no recent orders, no pending-payment alert, no profile completeness
prompt, no "verify your email" banner (no verification exists).

**Quick wins:**
- P0 [S] `COUNT(*)` queries; validate tab (U-D06).
- P1 [M] Next session card (when, collaborator, join/reschedule/cancel) +
  recent orders (5) + deliverables-ready alert + pending-payment nudge.
- P1 [S] Profile completeness checklist (name, phone, address, MFA) linking
  to the relevant tab/section.

### 3.4 `/account?tab=sessions`

**Works:** Lists bookings with join links; status badge.

**Issues:** U-D02 (no cancel/reschedule — dead component), U-D03 (reschedule
unsafe), UTC English dates, no upcoming/past split, no collaborator name, no
notes, join shown for terminal statuses, no add-to-calendar, no reminder
info, no order link (which purchase is this session for?).

**Quick wins:**
- P0 [M] Wire cancel (24h cutoff messaging + confirm + reason) — reuse the
  state machine messaging; hide join for cancelled/completed.
- P1 [M] Reschedule UI (slot picker from the booking engine, with cutoff +
  availability validation — U-D03); upcoming/past tabs; collaborator +
  product name; TZ-aware times (customer TZ from profile, default store TZ).
- P1 [S] Add-to-calendar (.ics download); order link; reminder status
  ("Reminder sent 24h before").
- P2 [M] Session detail page (notes, history, meeting info, reschedule
  history via `rescheduledFromId`).

### 3.5 `/account?tab=orders`

**Works:** Order list with totals and detail links.

**Issues:** U-C01 (empty for web users), U-C05 (guest orders invisible), no
date, no search/filter/pagination, raw status text, no reorder, no invoice.

**Quick wins:**
- P0 [S] U-C01 + U-C05 (the tab is useless until these land).
- P1 [S] Date + status badge + item count; search by order number; pagination.
- P1 [M] Reorder (add all items back to cart); download invoice (PDF from
  order snapshot); "need help?" deep link to contact with order number
  prefilled.
- P2 [M] Order tracking view (status timeline: placed → paid → shipped →
  delivered) once the order state machine (dashboard C-04) exists.

### 3.6 `/account?tab=deliverables`

**Works:** Lists deliverables with download buttons.

**Issues:** U-C05 (guest deliverables invisible — `userId` only), no date/
size/order, no generating/failed state, raw error display, `window.open`
popup risk (U-S06).

**Quick wins:**
- P0 [S] Query by order ownership too (deliverables whose order belongs to
  the user), not just `userId`.
- P1 [S] Metadata (date, size, order link); "generating…" state derived from
  jobs (pending deliverable jobs for the user's orders); failed state with
  "contact support" CTA.
- P2 [S] Preview (iframe PDF via presigned URL); bulk download.

### 3.7 `/account?tab=security`

**Works:** Password + MFA forms exist; status shown.

**Issues:** Dashboard S-01/S-02/S-04 in full (secret leak, unverified
enrollment, no current password, no session revocation, silent failures);
no confirm field; no session list; no login history; no MFA recovery codes;
no "sign out everywhere".

**Quick wins:**
- P0 [M] Dashboard Sprint 0 items (show-once secret, verified enrollment,
  current+confirm password, revoke others).
- P1 [M] Session list + revoke; recovery codes (hashed, single-use);
  login history (needs a `login_events` table or reuse `sessions.createdAt`).
- P2 [S] Passkey/WebAuthn option (needs new dependency — ADR required).

### 3.8 `/orders/[orderNumber]` — Order confirmation/detail

**Works:** Items + customization snapshot + totals + deliverables; cart
clearing on `?placed=1`; theme screen override hook.

**Issues:** U-C02 (no auth, enumerable numbers), U-S06 (public deliverable
downloads for guest orders), hardcoded totals labels, always-green status
badge, always-"Confirmed" title, no address/payment/tracking/invoice, no
timeline, no support link, no reorder, `window.open` downloads.

**Quick wins:**
- P0 [M] Auth/ownership or guest proof (U-C02); crypto order numbers.
- P1 [S] i18n totals labels; status-aware badge + title; shipping address +
  payment status display; support link with order prefilled.
- P1 [M] Timeline (placed/paid/fulfilled), invoice PDF download, reorder.
- P2 [M] Tracking number display (needs schema + admin entry — dashboard §3.7).

### 3.9 Header account popover + header (logged-in chrome)

**Works:** Avatar initial, email display, admin link gating, logout.

**Issues:** Hardcoded `aria-label`, no Escape/focus handling, no
`aria-expanded`; logout loses locale (U-S07); display name is email prefix
with CSS `capitalize` (no real name exists); mobile menu untranslated;
locale switcher loses path; popover has no "Orders" shortcut (goes to
`/account` overview — extra click to history), no pending-payment/session
badges.

**Quick wins:**
- P0 [S] Locale hidden field on logout; `aria-expanded`, Escape close.
- P1 [S] Direct links: Orders, Sessions, Deliverables; badges (next session,
  pending payment); real display name once `users.name` exists.
- P1 [S] Locale switcher preserves path; mobile menu uses `t()`.

### 3.10 Checkout / cart / booking as a logged-in user

**Works:** API checkout links identity correctly; booking reserve requires
login and sets `bookings.userId`.

**Issues:** U-C01 (web checkout drops identity), U-D01 (guest cart only,
merge dead), U-D08 (demo prefill), no address book, no saved payment
methods (provider-hosted only), booking picker shows UTC times with no TZ
choice, booking reserve → cart → guest checkout breaks the booking↔order
link (`confirmBookingForOrder` sets `orderId` but the order is guest).

**Quick wins:**
- P0 [S] U-C01 (pass `userId`, lock email when logged in).
- P1 [M] Address book (`addresses` table: label, name, phone, address,
  default) + checkout prefill + "ship to saved address" selector.
- P1 [M] Cart merge on login (U-D01); show "Logged in as …" + account link
  at checkout.
- P1 [S] Booking picker in customer TZ (from profile/store TZ), not UTC.
- P2 [M] Saved payment methods via provider customer IDs (Stripe/Conekta) —
  needs provider integration work, not just UI.

### 3.11 `/api/v1/account/**` + `/api/v1/auth/**` (parity)

**Works:** Ownership checks on order/booking detail routes (404-not-403);
money projection flags; Zod validation; Bearer-or-cookie auth.

**Issues:** List routes return unbounded arrays (`meta.count` only, no
pagination); no profile/address/preference endpoints (nothing to call);
deliverable download denies guest deliverables entirely (`userId !== user.id`
with `userId = null` → always deny — guest API users can never download,
while the web action allows anyone: opposite bugs in the two paths);
no password-reset/MFA-enrollment API (web-only actions); no rate limiting.

**Quick wins:**
- P1 [S] Pagination (`limit`/`offset` + `meta.total`) on all list routes.
- P1 [M] Profile/address endpoints alongside the web UI (one service layer,
  two callers — the pattern checkout already follows).
- P2 [S] Align deliverable auth across action/API (single helper).

---

## 4. Planned pages & features — evaluation

### 4.1 ISS-126 consent (customer-visible part)

Checkout will require terms/privacy acceptance with versioned storage
(`privacy_version`, `terms_version`, `consent_accepted_at` on orders). For
the panel this means: a consent component at checkout (separate
terms/privacy/marketing checkboxes with document links — not one blob), a
**consent receipt** on the order page ("You accepted Privacy v3 on …"), and
a consent history in the account (what was accepted, when, which version).
Add these to the ISS-126 acceptance criteria — currently the receipt/history
are not mentioned.

### 4.2 ISS-127 newsletter lifecycle (customer-visible part)

Subscribe with explicit consent + version, signed unsubscribe token,
`/unsubscribe` confirm page. Panel additions needed: newsletter preferences
in the account (subscribed? since when? consent version? unsubscribe
button that mints the same token flow), and a welcome email with the
unsubscribe link. Without the account-side preference, customers must wait
for an email to opt out.

### 4.3 Not spec'd anywhere (recommend adding)

| Feature | Why it matters for the panel |
|---|---|
| **Profile** (`users.name`, phone, locale, timezone) | Greeting, checkout prefill, booking `customerName`, TZ-aware times. Smallest schema change with the largest UX payoff. |
| **Address book** | Checkout re-asks everything today (U-D08). One saved address removes 6 fields. |
| **Password reset + email verification** | U-S02 — without these the account is a trap for locked-out users. |
| **Order tracking / timeline** | "Where is my order?" is the #1 support question; the panel cannot answer it. |
| **Reorder + invoice download** | Repeat purchase + expense/accounting needs. |
| **Wishlist** | Standard commerce expectation; needs a table. |
| **Reviews/ratings** | Post-delivery prompt in the account; needs a table + moderation. |
| **Notification preferences** | Email on/off per type (order, booking, marketing) — ISS-127 consent model extends naturally. |
| **Data export / account deletion (ARCO)** | MX LFPDPPP alignment (ISS-126 MX pack): customers must be able to export/delete their data from the panel. |
| **Guest order claim** | U-C05 — "Find my orders" by email + order number. |

---

## 5. Prioritised roadmap

### Sprint 0 — Stop the bleeding (1–2 weeks)

| # | Item | Findings | Effort |
|---|---|---|---|
| 0.1 | Pass `userId` in web checkout; lock email when logged in | U-C01 | S |
| 0.2 | Auth/ownership on `/orders/[orderNumber]`; crypto order numbers | U-C02 | M |
| 0.3 | Ownership check inside `cancelBooking`/`rescheduleBooking` | U-C03 | S |
| 0.4 | Render login/register errors; fix error mapping | U-C04, U-S08 | S |
| 0.5 | MFA secret show-once + verified enrollment; password current+confirm | Dashboard S-01/S-02/S-04 | M |
| 0.6 | Deliverable download auth (single helper for action + API) | U-S06 | S |
| 0.7 | Guest-order claim on register/login | U-C05 | M |
| 0.8 | Wire booking cancel into sessions tab; hide join for terminal | U-D02 | M |

### Sprint 1 — Make the panel usable (2–3 weeks)

| # | Item | Findings | Effort |
|---|---|---|---|
| 1.1 | Profile (`users.name`/phone/TZ) + address book + checkout prefill | §4.3, U-D08 | M |
| 1.2 | Password reset + email verification | U-S02 | L |
| 1.3 | Rate limiting (login/register) + dummy-hash timing | U-S01 | M |
| 1.4 | Sessions tab: upcoming/past, TZ-aware, reschedule with slot validation | U-D03, §3.4 | M |
| 1.5 | Orders tab: date/badge/search/pagination/reorder/invoice | §3.5 | M |
| 1.6 | Overview: next session, recent orders, pending-payment alert | U-D07 | S |
| 1.7 | Session list + revoke; revoke-on-password-change | U-S03 | M |
| 1.8 | i18n sweep (hardcoded strings, status labels, TZ formatting) | §2.4 | M |
| 1.9 | Cart merge on login | U-D01 | M |

### Sprint 2 — Make it a product (3–5 weeks)

| # | Item | Findings | Effort |
|---|---|---|---|
| 2.1 | Order tracking timeline + invoice PDF | §3.8 | M |
| 2.2 | Consent receipt + history (ISS-126 customer side) | §4.1 | S |
| 2.3 | Newsletter preferences in account (ISS-127 customer side) | §4.2 | S |
| 2.4 | Notification preferences; data export/deletion (ARCO) | §4.3 | M |
| 2.5 | Wishlist; reviews | §4.3 | M |
| 2.6 | API parity: pagination, profile/address endpoints | §3.11 | M |
| 2.7 | Passkeys; saved payment methods | §3.7, §3.10 | L |

### Suggested issue breakdown


> **Numbering (re-planned 2026-12-05).** The suggested block in this
> document is **ISS-180…ISS-189** (8 issues). `ISS-131` belongs to the legal-mode
> guard (PR #72) and `ISS-156`…`ISS-167` to `GLOBAL-AUDIT.md`; see
> `ISSUES.md` for the full allocation. Cite the document IDs (`C-01`, `U-C01`,
> `F-C01`) in commits — they never change.

- **ISS-180** — Identity linking: checkout `userId`, guest claim, cart merge (U-C01/C05, U-D01).
- **ISS-181** — Order/booking authorization hardening (U-C02/C03, U-S06, crypto numbers).
- **ISS-182** — Auth recovery: password reset + email verification + rate limiting (U-S01/S02).
- **ISS-183** — Profile + address book + checkout prefill.
- **ISS-184** — Sessions tab completion: cancel/reschedule, TZ, calendar export (U-D02/D03).
- **ISS-185** — Orders/deliverables tab completion: search, reorder, invoice, generating states.
- **ISS-186** — Security tab: sessions list, recovery codes, login history (U-S03/S04).
- **ISS-187** — Panel i18n/usability sweep (errors, hardcoded strings, a11y, popover).

---

## Appendix A. Evidence index

- Checkout drops identity: `actions/commerce.ts:116-131` vs `api/v1/checkout/route.ts` (`userId: user?.id`).
- Order page no auth: `orders/[orderNumber]/page.tsx:28-31`; numbers: `orders/service.ts:18-22`.
- Booking ownership ignored: `booking/service.ts:300-380` vs API checks in `api/v1/account/bookings/[bookingNumber]/*/route.ts`.
- Errors never rendered: `actions/auth.ts:22,27,40,66,73` vs `login/page.tsx` / `register/page.tsx` (no `searchParams`).
- No reset/verify: grep `forgot|reset.*password|verify.*email` in `src/app` → none (only legal-pack TODO text).
- No rate limit: only `modules/identity/owner-claim-rate-limit.ts` exists.
- Cart merge dead: `cart/service.ts:248` defined; grep callers → test only.
- Dead booking UI: `components/booking/customer-session-actions.tsx` imported nowhere; `customerRescheduleBookingAction` called nowhere.
- Reschedule no slot check: `booking/service.ts:300-340`.
- Cancel overwrites notes: `booking/service.ts:365-372` (`customerNotes` vs unused `cancelReason` column).
- Demo prefill: `checkout/page.tsx:104,119,129,139,149,159,169`.
- Logout locale: `actions/auth.ts:88-97` vs logout forms (no `locale` field) in `account/page.tsx:76-83`, `account-popover.tsx:85-93`.
- Register roles: `identity/service.ts:14` (`["customer","admin"]`) vs `registerCustomerAccount` hardcoding `customer`.
- Hardcoded totals: `orders/[orderNumber]/page.tsx:121-137`; download button: `download-button.tsx`.
- UTC dates: `account/page.tsx:137` (`toUTCString`), `booking-slot-picker.tsx` (`timeZone: "UTC"`).

## Appendix B. What is genuinely good (keep it)

- Session cookie design (opaque DB token, `httpOnly`, `lax`, `Secure` in prod,
  expiry + `is_active` enforced in `getCurrentUser()`).
- API account routes' ownership pattern (404 for missing *and* not-yours) —
  the web pages should copy it.
- Booking state machine with 24h cutoff + 10-min grace (the UI just doesn't
  expose it yet).
- Immutable order snapshots + customization snapshot rendering on the order page.
- Lazy presigned deliverable URLs (never in SSR HTML).
- `autoComplete` attributes correct on login/register; TOTP field present.
- Owner-setup page: `robots noindex`, rate-limited claim, 404 after setup —
  a model for the missing reset flow's token handling.
