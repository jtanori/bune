# Admin Spec

## Access control (server-side, non-negotiable)

Every `src/app/[locale]/admin/**` page and every admin server action calls
`getCurrentUser()` and a capability check (`can(...)` / `assertCan`) **before** any
data access or mutation. The admin layout's check is a UI convenience only; it is not
authorization.

Sessions are opaque tokens stored in `sessions.token`; the `commerce_session_user`
cookie holds only that token. Forged or expired tokens and users with
`is_active = false` resolve to no user (`getCurrentUser()` returns `null`).

| Surface | Capability |
|---|---|
| Admin layout / portal | `portal:access` |
| Inventory page + `adjustInventoryAction` | `inventory:manage` |
| Products list + product edit page | `catalog:manage` |
| `createProductAction` | `catalog:manage` |
| `updateProductAction` / `archiveProductAction` (ISS-117) | `catalog:manage` (throws `Forbidden` before any mutation) |
| Orders list + order detail page | `orders:view_all` |
| `assignOrderAction` | `orders:assign` |
| `updateOrderStatusAction` (fulfill / cancel) | `orders:update_assigned` (admin holds it; collaborators only on assigned orders) |
| Users page + `updateUserRoleAction` | `users:manage` |
| Jobs page + `drainJobsAction` | `jobs:manage` |
| Collaborator views (`my-*` pages, collaborator dashboard branch) | scoped queries; **no monetary fields** — `OperationalAssignedOrder` excludes totals by construction (ISS-117 DASH-P1-AC-05) |

Denied behavior: pages `redirect()` to `/${locale}/admin` (or `/login` when
unauthenticated); server actions throw `Error("Forbidden: …")` before touching the
database. Regression guard: `tests/integration/admin-rbac.test.ts`.

## Surfaces (ISS-117 Phase 1 — shipped)

- **Dashboard** (`/admin`): admin branch adds low-stock and failed-jobs KPIs and a
  today's-sessions counter; the inventory table highlights rows at or below
  `storeConfig.inventory.lowStockThreshold` (`src/config/store.config.ts`, default 5).
- **Products list** (`/admin/products`): search (title/slug), filter by productType
  and archive state, per-product stock badge with low-stock highlight, links to edit.
- **Product edit** (`/admin/products/[id]/edit`): tab container —
  *Details* edits scalars + attributes + variants + customization options
  (ISS-113/115 fields) and posts nested `variants`/`options`/`attributes` JSON to
  `updateProductAction`; *Prompts* (ISS-116) renders the 5 deterministic marketing
  drafts (`src/modules/catalog/marketing-prompts.ts`) with copy-to-clipboard and
  `.txt` download. No LLM or network calls; drafts are pure functions of product data.
  Variant reconciliation never deletes: omitted existing variants are deactivated
  (`isActive = false`) so order/cart/booking references stay intact.
- **Orders list** (`/admin/orders`): status filter + search (order number, customer
  email), per-row assign/status controls, links to detail.
- **Order detail** (`/admin/orders/[orderNumber]`): immutable purchase snapshot —
  line items with `options_snapshot`, shipping/billing address snapshots, payment
  records, linked bookings — plus mark-fulfilled / cancel / assign actions.
  Refunds are issued manually at the payment provider until the payout integration
  (ISS-105 follow-up) lands; the UI states this explicitly.
- Collaborator variants must never receive `totalInCents`/`subtotalInCents` or
  aggregates.

## Surfaces (planned — later phases)

- Newsletter subscriber viewer (ISS-117 Phase 3). One-click unsubscribe is out of
  scope for v1; removal is manual SQL until then (see `PAGES_SPEC.md` §6.4).
- Dashboard home, sessions, customers, deliverables refinements — see ISS-117
  Phase 2/3.
