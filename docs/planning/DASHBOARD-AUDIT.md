# Dashboard Audit — Admin / Collaborator / Customer Portals

**Date:** 2026-12-05
**Branch audited:** `arena/1789fed8-com` (from `main` @ `d9432ab`)
**Scope:** every page under `src/app/[locale]/admin/**`, `src/app/[locale]/account/**`,
their server actions (`src/app/actions/{admin,portal,commerce,deliverables}.ts`),
the `/api/v1/admin/**` parity surface, `messages/{en,es-MX}.json` (Admin / Collaborator /
Account namespaces), `src/infrastructure/db/schema.ts` (tables with no UI),
and the planned pages in ISS-126 / ISS-127 / ISS-117 out-of-scope.
**Method:** static code review only (no DB run, no `verify.sh`). Every finding cites
file + line evidence so it can be re-checked without trusting this document.
**Status:** `Implemented (unverified)` — this is an audit, not a fix. No code was changed.

---

## 0. Executive summary

The dashboard is a **functional MVP, not yet merchant-ready**. ISS-117 shipped a lot:
19 admin routes, per-page capability checks, collaborator revenue opacity at the
projection layer, and a clean i18n key-parity story (466/466 keys in both locales).
That foundation is real and should be kept.

But a merchant cannot run a real store on it today without SQL and workarounds:

| Verdict | Count |
|---|---|
| Critical bugs (broken on the happy path) | 4 |
| High security / leak / integrity issues | 9 |
| Medium incoherences / anti-patterns | 14 |
| Pages with no pagination, no export, or no search | 13 of 19 |
| Shipped pages not linked from navigation (orphans) | 3 |
| Tables with zero admin UI | 8 |
| Hardcoded (untranslated) strings in admin/account | ~35 sites |

**The five things that most block real use:**

1. **The dashboard's own inventory adjust is broken** (`delta` vs `adjustment`) — the
   first screen a merchant touches throws on every submit.
2. **Order status has three incompatible vocabularies** and no state machine. The UI
   writes `fulfilled` (not a valid `OrderStatus`), and any staff/collaborator can
   set `paid` manually — violating the product invariant *"orders are marked paid
   solely upon webhook confirmation"*.
3. **Product creation bypasses the catalog service entirely** — no transaction, no
   `productType`, no category/attributes/images/options/booking-config, no slug
   handling. Booking and digital products cannot be created from the UI at all.
4. **There is no import/export anywhere except newsletter CSV-out.** No catalog
   import (CSV/JSON), no order/inventory export, no subscriber import, no bulk
   operations. Onboarding a real catalog means one-by-one form fills.
5. **The MFA secret is rendered in plaintext on every visit** to `/account?tab=security`,
   and the deliverable download action lets unauthenticated callers fetch any
   guest deliverable by ID. Both are leaks, not just smells.

The rest of this document is organised so each finding can become an issue:
cross-cutting findings first (§2), then **every current page** (§3) and **every
planned page** (§4) with a concrete quick-win list, then a prioritised roadmap (§6).

---

## 1. Inventory map — what exists today

### 1.1 Current pages (19 routes + 1 redirect)

| # | Route | Role | Capability | Lines |
|---|---|---|---|---|
| 1 | `/admin` (dashboard home, role-branched) | admin + collaborator | `portal:access` | 259 |
| 2 | `/admin/layout` (top nav) | staff + collaborator | `portal:access` | 127 |
| 3 | `/admin/products` (list) | admin/owner | `catalog:manage` | 193 |
| 4 | `/admin/products/new` (create) | admin/owner | `catalog:manage` (action) | ~150 |
| 5 | `/admin/products/[id]/edit` (Details + Prompts tabs) | admin/owner | `catalog:manage` | 196 + 3 client files |
| 6 | `/admin/orders` (list) | admin/owner | `orders:view_all` | 196 |
| 7 | `/admin/orders/[orderNumber]` (detail) | admin/owner | `orders:view_all` | ~300 |
| 8 | `/admin/inventory` | admin/owner | `inventory:manage` | 99 |
| 9 | `/admin/sessions` (all bookings) | admin/owner | `bookings:manage_all` | 326 |
| 10 | `/admin/bookings` → redirect to `/sessions` | — | — | 15 |
| 11 | `/admin/users` | admin/owner | `users:manage` | 94 |
| 12 | `/admin/customers` + `/customers/[id]` | admin/owner | `users:manage` | 137 + 210 |
| 13 | `/admin/jobs` | admin/owner | `jobs:manage` | 203 |
| 14 | `/admin/deliverables` | admin/owner | `orders:view_all` (+`jobs:manage` to retry) | 155 |
| 15 | `/admin/newsletter` + `/newsletter/export` (CSV) | admin/owner | `users:manage` | 101 + 62 |
| 16 | `/admin/my-sessions` | collaborator (+staff) | scoped query | 106 |
| 17 | `/admin/my-orders` | collaborator (+staff) | scoped query | 69 |
| 18 | `/admin/my-calendar` | collaborator (+staff) | `bookings:manage_own_schedule` (action) | 187 |
| 19 | `/admin/my-profile` | collaborator (+staff) | `bookings:manage_own_schedule` (action) | 52 |
| 20 | `/account` (customer portal, 5 tabs) | customer (+staff) | session | 277 |

### 1.2 Planned pages (spec'd, not built)

| Page | Source | Capability |
|---|---|---|
| `/admin/settings/legal` (Identity / Jurisdiction / Documents / Readiness) | ISS-126 §A | `legal:manage` (owner only) |
| `/admin/compliance` (read-only readiness) | ISS-126 §A | `legal:manage` (owner only) |
| `/unsubscribe?token=…` (GET confirm + POST) | ISS-127 Phase B | public, signed token |
| `/admin/contact` (inbox: list/detail/reply/notes/tags/bulk/CSV) | ISS-127 Phase C | staff (`isStaff`) |
| Store settings UI | ISS-117 out-of-scope | — |
| Discounts engine UI | ISS-117 / EPIC-011 deferred | — |
| Shipping zones/rates UI | ISS-117 out-of-scope | — |
| Analytics beyond KPIs | ISS-117 out-of-scope | — |
| Webhook event log viewer | ISS-117 out-of-scope | — |
| Bulk ops / CSV import | ISS-117 out-of-scope | — |
| Activity log viewer | ISS-117 out-of-scope | — |

### 1.3 Tables with no admin UI at all (schema exists, dashboard blind)

| Table | What it holds | Consequence |
|---|---|---|
| `categories` | Catalog categories (hierarchical) | Cannot create/edit categories; product edit can only pick from seeded rows |
| `product_images` | Product media | Cannot add/edit/reorder images; PDP gallery is unmanageable from UI |
| `booking_configs` | Duration/buffer/assignee/max-advance per booking variant | Booking products cannot be tuned; defaults are invisible |
| `admin_audit_log` | Append-only audit trail (ISS-124) | Written for role changes, **never viewable** — audit without a viewer |
| `processed_webhook_events` | Payment webhook dedupe ledger | Cannot debug payment issues; no replay visibility |
| `carts` / `cart_items` | Active + abandoned carts | No abandoned-cart view, no cart inspection |
| `payments` (standalone) | Payment records (only visible per-order) | No payments list, no reconciliation, no refund queue |
| `sessions` (auth) | Login sessions | Cannot revoke a user's sessions from UI (needed for offboarding) |
| `app_settings` | Key/value settings incl. `owner_governance` lock row | No settings surface; store config is code-only (`store.config.ts`) |

---

## 2. Cross-cutting findings

Severity: **C**ritical / **H**igh / **M**edium / **L**ow.
Effort for the fix: **S** (≤1 day) / **M** (2–5 days) / **L** (1–2 weeks).

### 2.1 Critical bugs — broken on the happy path

**C-01 · Dashboard inventory adjust always throws.** `admin/page.tsx:182` submits
`name="delta"`, but `adjustInventoryAction` (`actions/commerce.ts:153`) reads
`formData.get("adjustment")` → `parseInt(null)` → `NaN` → `throw "Invalid variant
or adjustment value"`. The dedicated inventory page uses the correct name, so the
bug is dashboard-only — which makes it worse, because the dashboard is the first
screen. **Fix (S):** rename the field; add an E2E that submits from the dashboard.

**C-02 · `createProductAction` bypasses `catalogService.createProduct`.**
`actions/admin.ts:44-95` does three separate non-transactional inserts and ignores
`productType`, `categoryId`, `attributes`, `metadata`, `images`, `options`, and
booking config. Consequences: (a) every UI-created product is `physical` (schema
default) — the PAGES_SPEC claim *"Create physical, digital, or booking products"*
is false for the UI; (b) a slug/SKU collision throws a raw DB error (500), unlike
`updateProductAction` which maps it to a friendly redirect; (c) partial failure
leaves an orphan product with no variant/inventory; (d) `currency` is unvalidated
(any string), `initialStock` NaN is not checked. The API route correctly uses
`catalogService` via `createProductForAdmin` — UI and API have diverged.
**Fix (M):** rewrite the action on top of `catalogService.createProduct` + Zod
(`CreateProductSchema`), redirect to the new product's edit page.

> **Status (2026-12-06).** The service bypass itself is **fixed**: `createProductAction`
> now validates with `CreateProductSchema` and writes through
> `catalogService.createProduct` in one transaction, so (b) duplicate slug/SKU is a
> redirect, (c) partial failure cannot leave an orphan, and (d) `currency`/`initialStock`
> are validated. **C-02a is fixed** — the insert that omitted `availableStock` is gone.
> **What remains of C-02's scope — two separate gaps, not one:**
>
> 1. **The action drops `categoryId`.** `createProductAction` forwards `productType`
>    and `attributes` (`actions/admin.ts:69-70`) but never reads `categoryId`, so a
>    submitted value is discarded before `CreateProductSchema` sees it.
>    `updateProductAction` does read it (`:132,142`), so create and update disagree.
> 2. **The form offers none of it.** The new-product page has no `productType`,
>    `categoryId`, `metadata`, `images`, `options`, or booking configuration fields
>    (`admin/products/new/page.tsx` — its only `name=` values are the title, slug,
>    description, variant name, SKU, price, currency, and initial stock). Every
>    UI-created product is therefore `physical` by schema default.
>
> So (a) is open in two places: the action for `categoryId`, the form for the rest.
> This residual is **not yet owned by an issue** — ISS-170 tracks it in prose only,
> which is not a tracker handle. Filed separately when the owner allocates a number.
>
> **C-02a (2026-12-05, found while writing ISS-170 — canonical here).** The
> action's third insert omits `availableStock`, which the column defaults to
> **0** while `totalStock` is written. Availability is read from
> `availableStock` (`inventory/service.ts:52`) and `adjustStock` moves both
> columns together (`:149`), so this is not self-healing: **every product
> created through the dashboard is created with zero sellable stock** and fails
> at checkout with `InsufficientStockError` while the admin screen displays a
> positive figure. `catalogService.createProduct` sets it correctly
> (`service.ts:204-209`), so the C-02 rewrite *is* the fix — this raises C-02
> from P1 "divergence" to P0 "the primary product-creation path produces an
> unsellable product". It also narrows the "(c) orphan product" framing above:
> the damage is on the *successful* path, not only on partial failure. Tracked
> in **ISS-170** DSH-AC-04.

**C-03 · Order status vocabulary is incoherent across three layers.**
`OrderStatus` (`modules/orders/types.ts:33`) = `pending_payment | paid |
processing | shipped | delivered | cancelled | refunded`.
The admin UI writes `paid | fulfilled | cancelled` (`actions/portal.ts`,
`admin/orders/page.tsx`, `my-orders`). The API writes `paid | processing |
shipped | delivered | cancelled | refunded` (`modules/api/admin-orders.ts:72`).
`fulfilled` is not a valid `OrderStatus` — orders fulfilled from the UI are
invisible to API filters and break any consumer expecting the type union. The
orders list filter only offers 4 of 7 statuses, so `processing/shipped/delivered/
refunded` orders cannot be filtered at all. **Fix (M):** pick one vocabulary
(recommend the `OrderStatus` union + a `fulfilled` alias mapping, or migrate the
union), add a real order state machine (see C-04), and align UI/API/filters.

**C-04 · No order state machine; `paid` can be set manually.**
`orderService.updateOrderStatus` (`modules/orders/service.ts:239`) and
`collaboratorService.updateAssignedOrderStatus` write any status with no
transition validation, no stock release on cancel, no payment check. The orders
list and `my-orders` both offer `paid` as a manual option — directly violating
Product Contract invariant #4 (*"Orders are marked paid solely upon cryptographic
webhook confirmation"*). A collaborator can also move `cancelled → paid` or
`fulfilled → cancelled` (no stock/payment side effects either way). Contrast with
bookings, which *do* have `validateBookingStatusTransition`. **Fix (M):** add
`validateOrderStatusTransition` mirroring the booking pattern; remove `paid`
from manual selects (or gate it behind a `payments:override` capability with
audit); release reserved stock on cancel via `inventoryService.releaseReservation`.

### 2.2 Security & leaks

**S-01 · MFA secret rendered in plaintext on every visit (H).**
`account/page.tsx:253-256` shows `Secret: {dbUser.mfaSecret}` whenever MFA is
enabled — not just at enrollment. Anyone with a hijacked session (or shoulder
surfing, or a screenshot) gets a permanent TOTP bypass. **Fix (S):** show the
secret + QR exactly once at enrollment, then never again; store only a hash or
at minimum stop rendering it.

**S-02 · MFA enrollment is broken and unverified (H).**
`toggleCustomerMfaAction` (`actions/portal.ts:371`) generates
`crypto.randomBytes(16).toString("hex")` and sets `mfaEnabled=true` immediately —
no verification code is ever requested, so a typo'd secret locks the user out
with no recovery flow. The hex secret also cannot be scanned by standard
authenticator apps (they expect base32 + `otpauth://` URI); `modules/identity/
totp.ts` expects hex (`Buffer.from(secret,"hex")`), and the unused
`generateTwoFactorSecret()` (20 bytes) disagrees with the action (16 bytes).
Disabling MFA requires no password or TOTP re-authentication. **Fix (M):**
pending-secret → verify-code → enable flow, QR/`otpauth` URI, re-auth to disable,
one shared generator.

**S-03 · Deliverable download IDOR / guest bypass (H).**
`getDeliverableDownloadUrlAction` (`actions/deliverables.ts`): for unauthenticated
callers it only checks the *order* exists, then returns a presigned URL for any
`deliverableId`. For authenticated non-staff, the check is
`if (deliverable.userId && deliverable.userId !== user.id)` — so deliverables
with `userId = null` (guest orders) are downloadable by **any** logged-in user.
The API route (`api/v1/account/deliverables/[id]/download`) uses the stricter
`deliverable.userId !== user.id` and disagrees with the action. UUIDs are
unguessable, which lowers exploitability, but this is still broken access
control by construction. **Fix (S):** require auth; allow only owner, staff, or
a guest proof tied to the order (e.g. order number + email, or the existing
order-page session); align action and API.

**S-04 · Password change without current password or session invalidation (H).**
`changeCustomerPasswordAction` (`actions/portal.ts:355`) accepts any `newPassword`
≥ 8 chars, hashes, writes — no current-password check, no confirmation field in
the UI, no invalidation of other sessions, silent `return` on short passwords
(no feedback). A stolen session = permanent account takeover. **Fix (S):**
require current password + confirm field, show errors, revoke other sessions
(`sessions` table delete), audit the change.

**S-05 · `SELECT *` on `users` in three pages (H, leak-by-construction).**
`admin/users/page.tsx:18`, `admin/customers/[id]/page.tsx:32`, and
`account/page.tsx:29` do `db.select().from(users)` — pulling `passwordHash` and
`mfaSecret` into every render. Today only the account page renders the secret
(S-01), but the pattern means any future `JSON.stringify` / logging / client
component prop leaks credentials. The customers *list* page correctly projects
columns — the detail page should too. **Fix (S):** explicit column projections
everywhere; add a lint/test guard against `select().from(users)`.

**S-06 · Collaborator revenue opacity is projection-level, not query-level (M).**
`getAssignedOrdersForCollaborator` does `select().from(orders)` (all money
columns) then projects to `OperationalAssignedOrder`. The ADMIN_SPEC and code
comments claim *"proven at the query level"* — it is not; it is proven at the
projection layer. Any future change that returns the raw rows leaks revenue.
**Fix (S):** select only the operational columns in the query itself, so the
invariant holds even if the projection is bypassed.

**S-07 · No audit trail for destructive actions (H).**
`admin_audit_log` is written only for role changes (`owner-governance.ts`).
Inventory adjustments, order cancel/fulfill, product edits, session reassign,
job retry/drain, role-change *successes* (only denials are logged in
`portal.ts:72`), and the newsletter PII export write **nothing**. There is also
no viewer (§1.3). A merchant cannot answer "who cancelled this order?" — and
neither can you. **Fix (M):** `recordAuditEvent` on every mutation (actor,
entity, before/after) + `/admin/audit` viewer with filters.

**S-08 · Newsletter CSV export is unaudited PII exfiltration (M).**
`admin/newsletter/export/route.ts` streams all subscriber emails with no audit
row, no rate limit, no confirmation, and no expiry. Combined with S-07, a
compromised admin session can silently dump the list. **Fix (S):** audit every
export (actor, row count, filters), add a confirm step, consider expiring links.

**S-09 · No confirmation on destructive actions (M).**
Cancel order, drain queues, retry job, role change to admin/owner, inventory
adjust, exception delete — all single-click POSTs with no confirm dialog, no
undo, no reason field. `drainJobsAction` additionally runs `drainAllQueues()`
synchronously inside the request (will hit platform timeouts on a large queue
and block the worker). **Fix (S/M):** shared `<ConfirmDialog>`, reason fields
for cancel/adjust, async drain via cron/worker instead of in-request.

**S-10 · Error messages leak internals (L).**
`PresignedLinkButton` renders raw `result.error` (which is `error.message` from
storage/DB) to the admin UI; `new product` renders `Error: {error}` (raw code);
product edit maps *any* constraint failure to `slug_taken` via regex on the
message (`/duplicate key|unique|slug/i`) — fragile and misleading. **Fix (S):**
map to i18n keys, log details server-side only.

**S-11 · `target="_blank"` without `noopener` (L).**
All Jitsi/meeting links use `rel="noreferrer"` (which implies `noopener` in
modern browsers) — acceptable, but inconsistent with the codebase's own
`rel="noreferrer"`-only convention; standardise on `noopener noreferrer`.

### 2.3 Data integrity & anti-patterns

**D-01 · Inventory adjust breaks the stock invariant (H).**
`inventoryService.adjustStock` clamps `total` and `available` independently with
`GREATEST(0, …)`. With `total=10, reserved=8, available=2`, adjusting `-5` gives
`total=5, available=0, reserved=8` → `total ≠ available + reserved`. No reason,
no history, no audit. **Fix (M):** adjust `total` and recompute
`available = total − reserved` (clamped, with a warning if it would go negative),
require a reason, write an `inventory_adjustments` history row.

**D-02 · In-memory filtering + full-table loads everywhere (H, scaling).**
Dashboard loads *all* variants/products/inventory/jobs/bookings to count rows
(`admin/page.tsx:82-87`); orders loads *all* orders + staff and filters in JS
(`admin/orders/page.tsx:38-60`); products loads all products+variants+inventory
and filters in JS; users loads all users. No pagination on any list (limits of
50–200 with no "showing X of Y", no next page). At 10k orders this is a
multi-MB HTML page and a slow query. **Fix (M):** SQL `WHERE`/`COUNT`/`LIMIT`/
`OFFSET` + a shared `<Pagination>` component; dashboard KPIs via `COUNT(*)` /
`SUM` aggregations.

**D-03 · Fake streaming in newsletter export (M).**
The route claims 64 KiB `ReadableStream` chunks, but first builds the entire CSV
string from *all* rows in memory (`serializeSubscribersCsv(rows)`), then chunks
the bytes. Memory grows with list size; the stream buys nothing. **Fix (S):**
cursor-paginate the query and enqueue per batch, or accept buffering and say so.

**D-04 · Write-on-GET side effects (M).**
`ensureCollaboratorProfile` (insert profile + seed availability) runs on every
dashboard/calendar/profile render. GETs should not write; concurrent first
visits can race the insert. **Fix (S):** create the profile at role-assignment
time (already done in `updateUserRoleAction`) and make the getter read-only
with a graceful empty state.

**D-05 · Hidden-field profile hack (M).**
`my-calendar` hides `displayName`/`bio`; `my-profile` hides
`timezone`/`isAcceptingBookings` — both post to the same
`saveCollaboratorProfileAction`, which defaults missing fields
(`"Collaborator"`, `"America/New_York"`). Any future form that forgets a hidden
field silently resets the profile. **Fix (S):** split into two actions or make
the action partial-update (only fields present in FormData).

**D-06 · N+1 queries (M).**
`getAssignedOrdersForCollaborator` runs 2 queries per order (items + addresses).
Dashboard `inventoryRows` does in-memory `find` joins. **Fix (S):** `inArray`
batch loads or Drizzle relational queries.

**D-07 · Two divergent product-creation paths (M).** See C-02. UI bypasses the
service; API uses it. Any validation added to the service never reaches the UI.

**D-08 · `updateProductAction` swallows validation detail (M).**
`parseJsonArray`/`parseJsonObject` return `[]`/`{}` on invalid JSON — a
corrupted hidden field silently wipes variants/options/attributes instead of
erroring. The client serialises state, so a JS error mid-edit = data loss on
save. **Fix (S):** throw on malformed JSON; validate with Zod at the action
boundary (the service already does — surface its message).

**D-09 · Customers search wildcard injection (L).**
`sql`lower(email) like lower(${'%'+needle+'%'})`` does not escape `%`/`_` in
the needle, so a search for `%` matches everyone. Parameterised (no SQLi), but
semantically wrong. **Fix (S):** escape LIKE wildcards or use `ilike` with an
escaped pattern.

**D-10 · Sessions date filter timezone bug (M).**
`new Date(`${from}T00:00:00`)` parses in *server* local time, while
`scheduledStartAt` is timestamptz (UTC). On Vercel (UTC) a Mexico-City merchant
filtering "from 2026-12-05" gets a 6-hour-shifted window. Same class of bug in
`countTodaySessions` (server midnight). **Fix (S):** interpret filter dates in
the store/collaborator timezone and document it in the UI.

### 2.4 i18n holes

Key parity is good (466/466, ICU placeholders validated, scanner green). The
holes are **hardcoded strings the scanner cannot see** (it only checks
`t("key")` existence, never JSX text):

| File | Hardcoded |
|---|---|
| `admin/inventory/page.tsx:37,47-48` | `← Back to Dashboard`, `SKU`, `Product` |
| `admin/users/page.tsx:33,35,59,63` + subtitle paragraph | `Email`, `MFA`, `Enabled`/`Off`, `Owner — read-only`, the whole *"Owner rows are read-only…"* note |
| `admin/my-calendar/page.tsx` | `DAY_NAMES` (English only), `Date`, `Type`, `Reason`, `Custom Open`, `Holiday / Conference`, `Remove`, `No reason`, `to` |
| `admin/my-sessions/page.tsx` | `Customer:`, `Status:`, `Save` |
| `admin/page.tsx` | `Active`/`Paused`, fallback `"Product"` |
| `admin/orders/page.tsx`, `admin/sessions/page.tsx`, `admin/users/page.tsx`, `admin/products/page.tsx` | Status/role/productType `<option>` labels are raw DB values (`paid`, `no_show`, `collaborator`, `physical`…) in both locales |
| `admin/products/new/page.tsx` | `Error: {error}` (raw code) |
| `account/page.tsx` | `Secret:`, `Status:` |
| `admin/deliverables/presigned-link-button.tsx` | Raw `error` string |

Plus three systemic i18n issues:

- **Dates are inconsistent.** `my-sessions` and `account` use `toUTCString()`
  (always English, always UTC, ignores locale *and* the collaborator's timezone).
  Everything else uses `toLocaleString(locale)` with no `timeZone` — i.e. server
  TZ (UTC on Vercel), not store or collaborator TZ. A collaborator in
  `America/Mexico_City` sees session times 6 hours off. **Fix (S):** one
  `formatDateTime(date, locale, timeZone)` helper; store TZ in config, viewer TZ
  for collaborator surfaces.
- **Money entry is in cents.** `productPrice` label is *"Price (in cents)"* with
  default `2999`. Merchants will enter `29.99` and create a $0.30 product (or
  `2999` meaning $29.99 with no preview). The edit form's price inputs are
  placeholder-only cents fields with no formatted preview. **Fix (M):** enter
  major units (`29.99`) + currency, convert server-side, show formatted preview
  via `formatMoney`. Keep cents in storage (invariant #2) — just don't make
  humans do the math.
- **Duplicate/overlapping keys.** `Admin.copied` vs `copiedPrompt`,
  `copyAction` vs `copyPrompt`, `detailsSection` vs `detailsTab` — same strings,
  different keys, drifting translations. And ~20 keys are unused (footer links,
  `Booking.*`, `Collaborator.completeSession/noShow/specialist`) — the scanner
  checks missing keys, not unused ones. **Fix (S):** dedupe + unused-key report
  in CI.

### 2.5 Usability & accessibility gaps (systemic)

- **No pagination, no sorting, no column control** on any table (§D-02).
- **No feedback system.** Mutations either redirect with `?success=`/`?error=`
  codes or throw raw errors (500 page). No toasts, no inline field errors, no
  `loading.tsx`/`error.tsx` under `admin/`. Silent failures: `changeCustomer
  PasswordAction` returns silently; `updateUserRoleAction` returns silently on
  invalid input.
- **No confirmations, no undo** (§S-09). Cancel order and drain queue are one
  click from data loss / load spikes.
- **Placeholder-only inputs** in the product edit form (variants/options/
  attributes use `placeholder` with no `<label>`) — invisible to screen readers
  and gone once typed. Tables lack `<caption>`/`scope`; status is colour-only
  (red row = low stock); 10–11px text throughout; the tab container has no
  keyboard arrow navigation, `aria-controls`, or roving tabindex.
- **No active nav state, no breadcrumbs, no global search.** The admin layout
  is a wrapping top bar of 12 links; on mobile it wraps into a wall. There is
  no logout or "view storefront" link in the admin shell (must detour via
  `/account`), no locale switcher, and the role badge shows the raw role string.
- **Empty states are dead ends.** Most lists say "No X found" with no CTA
  ("Create product", "Clear filters", "Import CSV").
- **Orphan pages.** Customers, newsletter, and deliverables are not in the nav
  or dashboard — undiscoverable except by URL (§3.2).

---

## 3. Per-page evaluation (current pages)

Each page: **Works** / **Issues** / **Quick wins** (P0 = fix now, P1 = high value,
P2 = nice). Effort in brackets.

### 3.1 `/admin` — Dashboard home

**Works:** Role-branched (collaborator sees operational-only KPIs, zero money);
low-stock + failed-jobs KPIs; today's sessions; recent orders with detail links.

**Issues:** C-01 (broken adjust); KPI "Orders" actually counts the last 20
(`recentOrders.length` capped at 20 — mislabelled); full-table loads (D-02);
inventory table duplicates `/inventory` with no search/pagination (renders every
variant); no alerts list (counts without "what to do"); no revenue/trend;
`countTodaySessions` uses server midnight (D-10); collaborator branch shows
counts with no "next session" or "needs attention" list.

**Quick wins:**
- P0 [S] Fix C-01; relabel KPI to "Recent orders (20)" or query a real count.
- P0 [S] Replace the dashboard inventory table with a *low-stock alerts* list
  (top 10, link to inventory) + *failed jobs* list (link to jobs). The full
  table belongs on `/inventory` only.
- P1 [M] Add "Needs attention" queue: unfulfilled paid orders, pending_payment
  ageing, sessions in next 24h, failed deliverable generations.
- P1 [M] Revenue today / 7d / 30d (admin only) + orders trend sparkline —
  aggregates via SQL, not in-memory.
- P1 [S] Collaborator: next session countdown + join button, unfulfilled
  assigned orders list.
- P2 [S] Quick actions: New product, Import catalog, Drain queue, Export orders.

### 3.2 `/admin/layout` — Navigation shell

**Works:** Server-side `portal:access` guard; role-aware link sets.

**Issues:** 3 orphan pages (customers/newsletter/deliverables missing); no
active state; no sidebar/breadcrumbs/search; no logout/storefront/locale;
12-link wrapping top bar; raw role badge; collaborator/admin label namespaces
mixed in one bar.

**Quick wins:**
- **Implemented 2026-12-10 (#215):** the sidebar is grouped as Overview,
  Catalog, Sales & Bookings, Customers & Communication, Operations
  (collapsible), and Account, with owner governance in a labelled secondary
  group. `aria-current` follows client-side navigation via `usePathname`.
  Search, storefront/locale switching, and the remaining console items stay
  separate.
- P0 [S] Add Customers, Newsletter, Deliverables links (admin only).
- P1 [M] Sidebar grouped as Catalog (Products, Inventory, Categories*),
  Sales (Orders, Sessions, Customers, Newsletter), Operations (Jobs,
  Deliverables, Audit*), System (Users, Settings*, Compliance*), with
  `aria-current`, collapsible on mobile.
- P1 [S] Add logout, "View storefront", locale switcher, user email + role.
- P2 [M] Global search (product/order/customer/booking) — the API already
  supports product search; extend the pattern.

### 3.3 `/admin/products` — Product list

**Works:** Search (title/slug), type + archive filters, stock badge with
low-stock highlight, edit links, `catalog:manage` guard.

**Issues:** Full load + in-memory filter (D-02); no pagination/sorting; shows
only the *first* variant's price (multi-variant products mislead); stock badge
sums across variants (a product with 0 + 100 shows "100" green); no image
thumbnails; no category column/filter; no SKU search; no export/import/bulk;
empty state has no CTA.

**Quick wins:**
- P0 [M] SQL filtering + pagination + sort (created, title, stock).
- P0 [S] Fix stock badge: show per-variant min / "0 in one variant" warning;
  show price *range* when variants differ.
- P1 [L] **Catalog import (CSV/JSON)** — the headline missing feature. Template
  download, dry-run preview with per-row errors, SKU-based upsert, image URL
  column, stock column. Reuse `CreateProductSchema` validation. (See §6, ISS-131.)
- P1 [S] **CSV export** of the filtered list (reuse the newsletter serializer
  pattern, truly streamed).
- P1 [S] Duplicate/clone product; bulk archive/activate; bulk price adjust.
- P1 [S] Category filter + SKU search; image thumbnail column.
- P2 [M] Saved views; low-stock-only toggle.

### 3.4 `/admin/products/new` — Create product

**Works:** Simple single-variant form; success/error banners.

**Issues:** C-02 (bypasses service, no type/category/attributes/images/options/
booking-config); price in cents (i18n §2.4); stays on the form after success
(duplicate-submit risk, no path to edit); raw `Error: {code}`; no slug
auto-generation; no SKU uniqueness pre-check.

**Quick wins:**
- P0 [M] Rewrite on `catalogService.createProduct` (C-02); redirect to
  `…/products/{id}/edit?success=created`.
- P1 [S] Product-type selector that reveals booking fields (duration, buffer,
  assignee mode, max advance) and digital fields; category select; slug
  auto-suggest from title with live preview URL.
- P1 [M] Image URL fields (or S3 upload) + alt text; multi-variant rows
  (reuse the edit form's variant editor instead of a second implementation).
- P1 [S] Price in major units + formatted preview; duplicate SKU/slug check
  with inline error.

### 3.5 `/admin/products/[id]/edit` — Edit (Details + Prompts)

**Works:** Tab container; variants/options/attributes editing; never-delete
reconciliation (deactivate instead); Prompts tab with copy/download; friendly
slug error mapping; `catalog:manage` guard.

**Issues:** No images UI (table exists, zero surface); no booking-config UI;
no remove buttons for variants/options (only deactivate variant; options cannot
be removed at all); existing-variant stock not editable here (must detour to
/inventory); dimensions as raw JSON text; attributes silently overwrite
duplicate keys; `isArchived` checkbox label flips Active/Inactive confusingly;
no archive/unarchive button (only the checkbox); no dirty-state warning;
placeholder-only inputs (a11y); no SEO preview; `parseJson*` silent wipe (D-08).

**Quick wins:**
- P0 [S] Add remove buttons (variant → deactivate confirm; option → delete
  with warning if referenced by carts); fix archived checkbox to a labelled
  toggle + explicit Archive/Unarchive actions.
- P1 [M] **Images section**: URL add + S3 upload, alt text, reorder, delete,
  primary flag — writes `product_images`.
- P1 [M] **Booking config section** (when `productType=booking`): duration,
  buffer, assignee mode/specific collaborator, max advance, min lead — writes
  `booking_configs`.
- P1 [S] Stock editor for existing variants (set absolute, with reason → D-01
  history); structured dimensions (L×W×H + unit) instead of JSON.
- P1 [S] Slug preview + SEO title/description preview (from Prompts drafts);
  duplicate-key guard for attributes; dirty-form `beforeunload` warning.
- P2 [M] Clone product; version history (needs a `product_versions` table or
  reuse audit log); bulk variant price edit.

### 3.6 `/admin/orders` — Order list

**Works:** Status filter + order-number/email search; per-row assign + status
forms; detail links; `orders:view_all` guard.

**Issues:** C-03/C-04 (vocabulary + manual `paid`); full load + in-memory
filter; no pagination/date/amount/assignee/payment filters; status filter
missing 3 statuses; no export/bulk; no customer link; no totals row.

**Quick wins:**
- P0 [M] State machine + vocabulary alignment (C-03/C-04); remove manual `paid`.
- P0 [M] SQL filtering + pagination; add date-range + assignee + payment-status
  filters.
- P1 [S] **CSV export** of filtered orders (order, customer, items, totals,
  status, assignee) — finance/accounting need this.
- P1 [S] Bulk assign / bulk mark-fulfilled with confirm; customer name + SKU
  search.
- P2 [M] Saved views ("Unfulfilled", "Pending payment > 24h"); order totals
  footer (count + sum of filtered set, admin only).

### 3.7 `/admin/orders/[orderNumber]` — Order detail

**Works:** Immutable snapshot (items + options, addresses, payments, linked
bookings); fulfill/cancel/assign; manual-refund note; `orders:view_all` guard.

**Issues:** No timeline/history (who did what, when); payments lack provider
transaction IDs / webhook links; no refund workflow (note only); no shipment
tracking; no internal notes; customer email is plain text (no link to customer
profile); no deliverables section; no resend-email / print-invoice; cancel has
no confirm/reason and does not release stock (C-04).

**Quick wins:**
- P0 [S] Confirm + reason on cancel; release stock on cancel (C-04).
- P1 [M] Timeline from `admin_audit_log` (once S-07 lands) + payment webhook
  events; show provider transaction ID.
- P1 [S] Customer profile link; deliverables list with download buttons;
  resend confirmation email; print/PDF invoice.
- P1 [M] Refund workflow: "Record manual refund" (provider ref, amount, date)
  → sets `refunded` + audit; checklist linking to provider dashboard.
- P2 [M] Shipment tracking number + carrier (needs schema columns); internal
  notes; edit shipping address pre-fulfillment (audited).

### 3.8 `/admin/inventory` — Inventory

**Works:** Per-variant totals, ±10 adjust, `inventory:manage` guard.

**Issues:** D-01 (invariant break, no reason/history); no search/filter
(SKU/product/low-stock); no set-absolute; no reserved breakdown (which orders
hold stock?); single global threshold (no per-variant reorder point); no
export/bulk; hardcoded English headers (i18n §2.4); no pagination.

**Quick wins:**
- P0 [M] Fix adjust math (D-01) + reason field + history table.
- P1 [S] Search + low/out-of-stock filters; set-absolute input; export CSV.
- P1 [M] **Bulk adjust via CSV** (SKU, delta/set, reason) with dry-run.
- P1 [M] Reserved breakdown: list open orders reserving each variant.
- P2 [S] Per-variant reorder point (schema: `reorder_point`) replacing the
  global threshold; cycle-count mode.

### 3.9 `/admin/sessions` — All sessions (admin)

**Works:** Upcoming/past/all tabs; collaborator/status/date filters; reassign
(active-collaborator check); status correction; copyable Jitsi + voice links;
`bookings:manage_all` guard.

**Issues:** Limit 200, no pagination; date-filter TZ bug (D-10); status select
offers all statuses regardless of current (staff-unrestricted machine, no
audit); no customer notes shown; no detail view; no reschedule/cancel-reason;
no reminder status; no conflict check on reassign (assignee may be unavailable
at that time); no export; meeting links shown even for cancelled/completed.

**Quick wins:**
- P0 [S] Hide meeting links for terminal statuses; fix date TZ (D-10).
- P1 [M] Row detail drawer: customer notes, cancel/reschedule history,
  reminders sent, Jitsi regenerate.
- P1 [M] Reschedule UI (pick new slot from the booking engine) + cancel with
  reason; reassign conflict warning (check `collaborator_availability`).
- P1 [S] CSV export of filtered sessions; pagination.
- P2 [M] Week/calendar view; workload per collaborator.

### 3.10 `/admin/users` — Users & roles

**Works:** Role change with owner governance (last-owner protection, audit on
denial); owner rows read-only for admins; `users:manage` guard.

**Issues:** S-05 (`SELECT *`); no search/filter/pagination; no
deactivate/reactivate (the `is_active` flag exists but has no UI — offboarding
is impossible); no reset-password, no revoke-sessions, no create-user, no
last-login; no confirm on admin/owner promotion; hardcoded English (i18n §2.4);
no per-user audit history.

**Quick wins:**
- P0 [S] Column projection (S-05); confirm on promote-to-admin/owner.
- P1 [M] Deactivate/reactivate + revoke all sessions + force password reset
  (all audited); search/filter/pagination.
- P1 [S] Create user (invite) + last-login / MFA columns; per-user audit view.
- P2 [M] Bulk role change; MFA-enforcement report (who lacks MFA).

### 3.11 `/admin/customers` + `/customers/[id]`

**Works:** Email search (SQL, unlike orders); support-lookup detail (contact,
orders with admin money, sessions, deliverables); `users:manage` guard.

**Issues:** Limit 100/50, no pagination; LIKE wildcard bug (D-09); detail uses
`SELECT *` (S-05); no guest-order lookup by email (orders with `guestEmail`
but no `userId` are invisible here); no totals/LTV, no export, no merge, no
deactivate; deliverables table lacks status/order link.

**Quick wins:**
- P0 [S] Projection + LIKE escape (S-05/D-09).
- P1 [S] Pagination; guest orders by email section; export filtered customers.
- P1 [M] Customer timeline (orders + sessions + deliverables + contact
  messages once ISS-127 lands); deactivate; merge duplicates.
- P2 [M] LTV / order count (admin only, clearly labelled — the "no analytics"
  stance in the spec should be revisited for support use).

### 3.12 `/admin/jobs` — Job queue

**Works:** Per-queue health counts; failed list with retry (re-enqueue, audit
retention); recent jobs; `jobs:manage` guard.

**Issues:** In-request `drainAllQueues` (S-09); no payload/detail view (admin
cannot debug — spec forbids raw PII payloads, but a redacted view is needed);
no timestamps/duration in recent table; no filter by queue/status; no pause/
cancel; no worker health; retry creates an unlinked new row (no lineage).

**Quick wins:**
- P0 [S] Move drain to async (cron/worker trigger) + confirm; per-queue drain.
- P1 [M] Job detail: redacted payload, result, attempts timeline, retry
  lineage link, scheduled-at.
- P1 [S] Filters (queue/status), timestamps, duration; dead-letter list.
- P2 [M] Pause/resume queue; worker heartbeat display.

### 3.13 `/admin/deliverables`

**Works:** Per-order deliverable list; lazy presigned links (never in SSR HTML);
failed-generation re-enqueue gated on `jobs:manage`.

**Issues:** No status column (table has none — "generated" is inferred from
row existence); no customer column; failed list has no order/customer link;
raw error display (S-10); limit 100, no filters; no regenerate/preview.

**Quick wins:**
- P1 [S] Customer + status columns (derive status from jobs until a
  `deliverables.status` column exists); link failed jobs to orders.
- P1 [M] Regenerate button (re-enqueue generation for a specific deliverable);
  PDF preview (iframe via presigned URL); storage usage summary.
- P2 [S] Filters (order, customer, date); bulk download (zip).

### 3.14 `/admin/newsletter`

**Works:** Subscriber list + count; streamed CSV export (RFC 4180); 403 for
non-`users:manage`; PII never logged.

**Issues:** Fake streaming (D-03); no search/filter/pagination (limit 200);
no status/consent columns (ISS-127 adds them); **no unsubscribe/delete action**
— removal is manual SQL per spec, unacceptable in production; no import; no
audit on export (S-08); no growth view.

**Quick wins:**
- P0 [S] Audit exports (S-08); true streaming or honest buffering (D-03).
- P1 [M] Unsubscribe/delete per subscriber (until ISS-127's token flow lands,
  at minimum an admin action); search + source filter + pagination.
- P1 [S] **Subscriber import (CSV)** with dedupe report; export filtered set.
- P2 [S] Growth chart (signups/week); source breakdown.

### 3.15 `/admin/my-sessions` (collaborator)

**Works:** Assigned sessions with Jitsi/voice join; notes + status form;
collaborator transitions restricted by the state machine (completed/no-show
only, 10-min grace enforced server-side).

**Issues:** Shows *all* sessions ever (no upcoming/past split, no limit);
`toUTCString()` (wrong TZ + English); notes is a single-line input; `Save`
hardcoded; current status offered as a no-op option; join links shown for
cancelled/completed; no customer contact (no mailto/tel); no next-session
countdown; staff see the same page with a different status list (incoherent
with `/sessions`).

**Quick wins:**
- P0 [S] Upcoming/past tabs + limit; TZ-aware formatting (i18n §2.4); hide
  join for terminal statuses.
- P1 [S] Textarea notes; mailto/tel links; "next session in Xh" countdown;
  grace-period hint ("no-show available in 4m").
- P2 [M] Day/week view; prep checklist (customer notes + past sessions).

### 3.16 `/admin/my-orders` (collaborator)

**Works:** Assigned orders, operational-only (no money); items list; fulfill
action scoped to assigned orders.

**Issues:** No order detail (cannot see full address/phone — operationally
useless for fulfillment); no filter/search; status select offers `paid` with a
button labelled "Mark Fulfilled" (incoherent); only city/country shown;
N+1 queries (D-06); no tracking input.

**Quick wins:**
- P0 [S] Fix button/select coherence; remove `paid` (C-04).
- P1 [M] Operational order detail: full shipping address, contact, items,
  tracking number entry — still zero money columns.
- P1 [S] Filter by status; search by order number/customer; batch queries.

### 3.17 `/admin/my-calendar` (collaborator)

**Works:** Timezone + accepting-bookings toggle; weekly hours; day exceptions
with delete; seeded Mon–Fri defaults.

**Issues:** One window per day only (schema allows more; UI cannot express
split shifts); 5 timezones only (no `America/Tijuana`, `Cancun`, etc. — poor
for an MX store); exceptions are whole-day only (no time range, no recurring);
hidden-field hack (D-05); hardcoded English (i18n §2.4); no preview of
bookable slots; no DST warning.

**Quick wins:**
- P1 [M] Multiple windows per day (add/remove rows per day).
- P1 [S] Full IANA list via `Intl.supportedValuesOf("timeZone")`.
- P1 [M] Exception time ranges (start/end) + recurring (e.g. every Friday);
  "copy week" and slot preview for the next 14 days.
- P2 [S] Show upcoming booked sessions alongside availability (conflict
  visibility).

### 3.18 `/admin/my-profile` (collaborator)

**Works:** Display name + bio editing; hidden-field preservation of the other
profile fields.

**Issues:** Only 2 editable fields — no photo, specialties, languages, or rate
(the `collaborator_profiles` table has no such columns, so this is a schema
gap, not just UI); hidden-field fragility (D-05); no public-profile preview;
hardcoded labels (i18n §2.4).

**Quick wins:**
- P1 [M] Schema + UI: photo (S3 upload), specialties tags, languages,
  public-profile preview link.
- P1 [S] Split the profile action (D-05); add `htmlFor` labels.

### 3.19 `/account` — Customer portal

**Works:** 5 tabs (overview/sessions/orders/deliverables/security); order
history with money; deliverable downloads; password + MFA forms; admin link
for staff.

**Issues:** S-01/S-02/S-04 (MFA secret, broken enrollment, password change);
invalid `?tab=` renders a blank page; sessions in UTC English; no profile/
address editing; no order search; deliverables show content-type only (no
size/date/order); overview is counts only (no next session, no recent orders);
no newsletter/consent preferences; no session list.

**Quick wins:**
- P0 [S] S-01/S-02/S-04 fixes; validate `tab` with fallback to overview.
- P1 [M] Profile + address book (name, phone, addresses) — needed for
  checkout reuse; order search; next-session card with join/reschedule/cancel.
- P1 [S] Deliverable metadata (size, date, order link); session list with
  revoke; newsletter preferences + consent history (with ISS-126/127).
- P2 [M] Order tracking view; reorder button; wishlist (needs schema).

---

## 4. Planned pages — evaluation

### 4.1 ISS-126: `/admin/settings/legal` + `/admin/compliance` (owner only)

**Assessment:** The best-spec'd planned surface in the repo. Tabs (Identity /
Jurisdiction / Documents / Readiness), Zod validation, `legal:manage` server
checks, `admin_audit_log` on every write, optimistic concurrency, draft preview
without publishing, version snapshots, MX pack (RFC/PROFECO/ARCO/retracto),
checkout consent capture with versioned storage, and a release gate
(`check-legal-compliance.ts`) reusing one pure evaluator for CLI + UI. This is
the right shape.

**Gaps / risks in the plan:**
- **No locale editing workflow.** Documents are per-locale (`key/pack/locale`);
  the plan has no side-by-side EN/ES editing, no "missing translation" report,
  no fallback display rules in the editor. Add a locale-coverage matrix.
- **No diff/version compare.** Version history is read-only list — add
  side-by-side diff between versions and "restore as draft".
- **No scheduled publish / expiry.** Legal changes often need effective dates;
  add `effective_at` + scheduled activation.
- **Plain-text sections only** (rich-text explicitly out of scope) — acceptable,
  but the editor needs section-level validation (required sections per pack)
  with per-field links from Readiness (planned — keep it).
- **Consent UX on checkout** must not be a single checkbox blob: separate
  terms/privacy/marketing consents with version links, and a consent receipt
  on the order page (customer-visible proof).
- **Owner-only nav** must be server-enforced, not just hidden (AC-01 already
  requires this — good).

**Quick wins to add to the spec:** locale-coverage matrix; version diff +
restore; effective-date scheduling; consent receipt on order page; readiness
"export report" (PDF/CSV for counsel).

### 4.2 ISS-127: `/admin/contact` inbox + newsletter lifecycle + Resend

**Assessment:** Also well-spec'd: persist-first contact flow (mail failure
cannot lose a request), `contact_messages` + replies + tags + bulk + CSV,
signed unsubscribe tokens (HMAC, 180-day expiry, `timingSafeEqual`), rate-limit
buckets shared with newsletter, Resend fail-closed in production. Phase A/B/C
split is sensible.

**Gaps / risks in the plan:**
- **No SLA / assignment notifications.** Inbox without "unread count in nav",
  assignee email alerts, or SLA timers becomes a graveyard. Add unread badge
  in the admin layout + assignee notification (email) on assign.
- **No templates / macros.** Reply-by-email with no templates will be slow.
  Add saved reply templates (seeded, editable).
- **No spam scoring.** `spam` status is manual; add a simple heuristic
  (honeypot + rate limit already planned; add link-density / repeated-content
  flagging) before bulk-delete is safe.
- **Newsletter admin** (status filter, consent columns, CSV with lifecycle
  fields) is correctly scoped — add the import path (§3.14) and a
  "send test email" action.
- **Resend migration** must include a fallback alert: if `RESEND_API_KEY` is
  missing in production, fail closed *and* surface it in `/admin/jobs` /
  health, not just logs.

**Quick wins to add:** unread badge; assignee notifications; reply templates;
spam heuristics; health surfacing for email provider state.

### 4.3 Deferred surfaces (ISS-117 out-of-scope) — what "useful" means for each

| Deferred surface | Why it matters | Smallest useful version |
|---|---|---|
| Store settings UI | `store.config.ts` is code-only; every tweak = redeploy. Brand, free-shipping threshold, return window, feature flags, low-stock threshold are all merchant decisions. | `/admin/settings/store`: brand identity, merch thresholds, feature toggles — DB-backed (`app_settings`) with audit. |
| Discounts engine | No promo codes at all — the promo bar advertises free shipping with no engine behind it. | Codes (percent/fixed, min-cart, usage limit, expiry) applied server-side in checkout; admin CRUD + usage report. |
| Shipping zones/rates | Flat policy in code; no zones, no carrier rates. | Zones (country/state) + flat/weight rates; preview at checkout. |
| Analytics | Dashboard is counts only. Merchants need revenue, conversion, top products, inventory turns. | Revenue/orders trend, top products, low-stock & dead-stock lists (admin only). |
| Webhook log viewer | Payment debugging is blind (`processed_webhook_events` has no UI). | Filterable event list (provider, type, status, order link, replay button). |
| Bulk ops / CSV import | The single biggest usability gap (§3.3). | Catalog import/export first; then inventory bulk adjust, subscriber import, order export. |
| Activity log | `admin_audit_log` exists with no viewer (S-07). | `/admin/audit`: actor/entity/action/date filters, before/after diff. |

### 4.4 Surfaces nobody has spec'd yet (recommend adding)

- **Categories CRUD** (`/admin/categories`) — hierarchical, slug, sort, active.
- **Media library** (`/admin/media`) — S3-backed image manager feeding
  `product_images`; alt text, reorder, orphan detection.
- **Booking configs** (`/admin/booking-configs` or a tab in product edit) —
  duration/buffer/assignee/advance/lead per booking variant.
- **Payments** (`/admin/payments`) — cross-order reconciliation, refund queue.
- **Carts** (`/admin/carts`) — active/abandoned inspection (privacy-aware).
- **Auth sessions** (`/admin/sessions-auth` or per-user) — revoke on offboarding.
- **Refunds** — first-class workflow (see §3.7), not a note.

---

## 5. API parity gaps (`/api/v1/admin/**`)

The headless API covers products, orders, sessions, and inventory adjust — but
has **no** customers, users, jobs, deliverables, newsletter, categories, or
images endpoints. The dashboard and the API will drift (already visible in
C-02/C-03). Recommendation: every new dashboard capability ships with its API
counterpart (or an explicit "UI-only" decision recorded in ADMIN_SPEC), and the
order-status vocabulary is fixed in one shared module both layers import.

---

## 6. Prioritised roadmap

### Sprint 0 — Fix what's broken (1 week)

| # | Item | Findings | Effort |
|---|---|---|---|
| 0.1 | Dashboard adjust field rename + E2E | C-01 | S |
| 0.2 | MFA secret: show-once + verified enrollment + re-auth to disable | S-01, S-02 | M |
| 0.3 | Deliverable download auth (align action + API) | S-03 | S |
| 0.4 | Password change: current + confirm + revoke sessions | S-04 | S |
| 0.5 | `SELECT *` projections on users pages | S-05 | S |
| 0.6 | Order vocabulary + state machine; remove manual `paid` | C-03, C-04 | M |
| 0.7 | `createProductAction` on `catalogService` | C-02 | M |
| 0.8 | Orphan nav links (customers/newsletter/deliverables) | §3.2 | S |
| 0.9 | Audit every mutation + export; stub `/admin/audit` viewer | S-07, S-08 | M |

### Sprint 1 — Make daily operations possible (2–3 weeks)

| # | Item | Findings | Effort |
|---|---|---|---|
| 1.1 | Pagination + SQL filtering on all lists; shared `<Pagination>` | D-02 | M |
| 1.2 | Confirm dialog + reason fields; async job drain | S-09 | M |
| 1.3 | Inventory: fix math, reason + history, search, set-absolute | D-01 | M |
| 1.4 | Users: deactivate/reactivate, revoke sessions, reset password | §3.10 | M |
| 1.5 | Product edit: images, booking config, remove buttons, stock editor | §3.5 | L |
| 1.6 | Order detail: timeline, customer link, deliverables, refund recording | §3.7 | M |
| 1.7 | i18n sweep: hardcoded strings, TZ-aware dates, major-unit prices | §2.4 | M |
| 1.8 | Feedback system: toasts, inline errors, `loading`/`error` boundaries | §2.5 | M |

### Sprint 2 — The features that make it a product (3–5 weeks)

| # | Item | Findings | Effort |
|---|---|---|---|
| 2.1 | **Catalog import (CSV/JSON) + export** with dry-run preview | §3.3 | L |
| 2.2 | Order/inventory/subscriber export + inventory bulk adjust | §3.6–3.14 | M |
| 2.3 | Store settings UI (DB-backed config) | §4.3 | M |
| 2.4 | Categories CRUD + media library | §4.4 | M |
| 2.5 | Webhook log viewer + payments list | §4.4 | M |
| 2.6 | ISS-126 legal dashboard (as spec'd + §4.1 additions) | §4.1 | L |
| 2.7 | ISS-127 contact inbox + newsletter lifecycle (as spec'd + §4.2 additions) | §4.2 | L |
| 2.8 | Discount codes (smallest useful engine) | §4.3 | M |
| 2.9 | Collaborator: order detail, multi-window calendar, TZ fixes | §3.15–3.18 | M |
| 2.10 | Customer account: profile/address book, session list, consent history | §3.19 | M |

### Suggested issue breakdown


> **Numbering (re-planned 2026-12-05).** The suggested block in this
> document is **ISS-170…ISS-179** (10 issues). `ISS-131` belongs to the legal-mode
> guard (PR #72) and `ISS-156`…`ISS-167` to `GLOBAL-AUDIT.md`; see
> `ISSUES.md` for the full allocation. Cite the document IDs (`C-01`, `U-C01`,
> `F-C01`) in commits — they never change.

- **ISS-170** — Sprint 0 security + integrity fixes (S-01…S-05, C-01…C-04).
- **ISS-171** — Audit trail on all mutations + `/admin/audit` viewer (S-07).
- **ISS-172** — Pagination/filtering framework + list migrations (D-02).
- **ISS-173** — Catalog import/export (CSV/JSON) + bulk operations.
- **ISS-174** — Product media + categories + booking-config admin.
- **ISS-175** — Order lifecycle: state machine, refunds, tracking, timeline.
- **ISS-176** — Inventory history + bulk adjust + reorder points.
- **ISS-177** — i18n/usability sweep (hardcoded strings, TZ, money entry, a11y).
- **ISS-178** — Store settings UI + discounts (smallest useful).
- **ISS-179** — Webhook/payments/carts observability surfaces.

---

## Appendix A. Evidence index (spot-check list)

- Dashboard adjust bug: `admin/page.tsx:182` (`delta`) vs `actions/commerce.ts:153` (`adjustment`).
- Product creation bypass: `actions/admin.ts:44-95` vs `catalogService.createProduct` (`modules/catalog/service.ts:169`).
- Order vocabularies: `modules/orders/types.ts:33`, `actions/portal.ts` (`paid|fulfilled|cancelled`), `modules/api/admin-orders.ts:72`.
- No order machine: `modules/orders/service.ts:239`, `modules/collaborators/service.ts:252`.
- MFA secret render: `account/page.tsx:253-256`; enrollment: `actions/portal.ts:371-386`; TOTP hex: `modules/identity/totp.ts:51`.
- Deliverable IDOR: `actions/deliverables.ts` vs `api/v1/account/deliverables/[id]/download/route.ts`.
- Password change: `actions/portal.ts:355-365`.
- `SELECT *` users: `admin/users/page.tsx:18`, `admin/customers/[id]/page.tsx:32`, `account/page.tsx:29`.
- Projection-level opacity: `modules/collaborators/service.ts:189-230`.
- Audit only on role denial: `actions/portal.ts:72`; table: `schema.ts:75`.
- Inventory math: `modules/inventory/service.ts` (`adjustStock`).
- Full loads: `admin/page.tsx:82-87`, `admin/orders/page.tsx:38-60`, `admin/products/page.tsx:36-52`.
- Fake streaming: `admin/newsletter/export/route.ts:39-52`.
- Write-on-GET: `modules/collaborators/service.ts:45` (`ensureCollaboratorProfile`).
- Hidden fields: `admin/my-calendar/page.tsx:42-43`, `admin/my-profile/page.tsx:21-22`.
- N+1: `modules/collaborators/service.ts:198`.
- LIKE wildcards: `admin/customers/page.tsx:44`.
- Date TZ: `admin/sessions/page.tsx:59-63`, `admin/page.tsx:249-258`, `admin/my-sessions/page.tsx:35` (`toUTCString`).
- Orphans: `admin/layout.tsx:40-117` (no customers/newsletter/deliverables links).
- No images/categories/booking-config UI: grep `productImages|booking_configs` under `src/app/[locale]/admin` → only category *select* in product edit.

## Appendix B. What is genuinely good (keep it)

- Per-page + per-action capability checks (not layout-only) — the ISS-117
  regression-guard discipline is working; extend it to new surfaces.
- Collaborator revenue opacity as a *design constraint* (even if currently
  projection-level) — fix the query, keep the intent.
- Booking state machine with grace periods — the pattern orders should copy.
- Never-delete variant reconciliation; immutable order snapshots.
- Lazy presigned URLs (never SSR'd); newsletter PII never logged; CSV RFC 4180.
- i18n key parity + scanner + ICU validation; integer minor units end-to-end.
- Spec discipline (ADMIN_SPEC / PAGES_SPEC / ISS-117 evidence) — this audit
  exists because the specs are honest about scope. Keep writing them.

---

## 14. Implementation addendum — 2026-12-06 (Sprint 0 shipped)

§2.1 **C-01**, **C-02**, and the **C-02a** addendum are fixed on `main`. This
section exists because the audit text above still reads as open, and the spec
that tracked the fixes (`ISS-170`) carried no `Status` line — so for a day after
the merge, both the audit and the tracker described shipped work as pending.

**C-01 — dashboard inventory adjust.** `admin/page.tsx` now submits
`name="adjustment"`, matching `adjustInventoryAction`. The dashboard-only field
mismatch described in §2.1 is gone; the dedicated inventory page was always
correct.

**C-02 / C-02a — product creation.** `createProductAction` parses through
`CreateProductSchema`, writes via `catalogService.createProduct` in one
transaction, and redirects to the new product's edit page. The three
non-transactional inserts that omitted `availableStock` are gone, so C-02a's
"every dashboard-created product has zero sellable stock" no longer reproduces.
`scripts/audit/unsellable-stock.ts` remains the read-only backfill report for
rows created before the fix.

**Evidence.** PR #102 (merged 2026-12-06T03:36Z, `79aa8eb`);
`tests/integration/dashboard-sprint0.test.ts` has 7 cases covering **DSH-AC-01**
(post the field the dashboard renders), **DSH-AC-02** (floor at zero), **DSH-AC-03**
(unauthenticated → redirect), **DSH-AC-04** (create → cart, the C-02a regression),
**DSH-AC-06** (duplicate slug → redirect) and the price half of **DSH-AC-07**
(non-numeric price rejected). It does **not** cover DSH-AC-05 (product fields),
the negative/`NaN` *stock* half of DSH-AC-07, or DSH-AC-08 (mid-transaction
failure) — those are open and belong with the C-02 residual above.

**Still open, unchanged.** `F-C02` (inactive variants render on the PDP) and
`F-C03` (free-shipping copy vs. the actual flat **$5** charge — `CHECKOUT_SHIPPING_IN_CENTS = 500` cents, `src/modules/checkout/service.ts:38`) per §5.1; `C-03`/`C-04` remain
ISS-175. Appendix A's spot-check list is historical and now partly describes the
pre-fix code — read it as "what the audit found", not "what the code does".
