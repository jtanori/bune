# Admin Spec

## Access control (server-side, non-negotiable)

Every `src/app/[locale]/admin/**` page and every admin server action calls
`getCurrentUser()` and a capability check (`can(...)` / `assertCan`) **before** any
data access or mutation. The admin layout's check is a UI convenience only; it is not
authorization.

Sessions are opaque tokens stored in `sessions.token`; the `commerce_session_user`
cookie holds only that token. Forged or expired tokens and users with
`is_active = false` resolve to no user (`getCurrentUser()` returns `null`).

| Surface                                                                    | Capability                                                                                                                  |
| -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Admin layout / portal                                                      | `portal:access`                                                                                                             |
| Legal settings, compliance and every `actions/legal.ts` mutation (ISS-126) | `legal:manage` — owner only; nonowners rejected before legal access, navigation hidden                                      |
| Inventory page + `adjustInventoryAction`                                   | `inventory:manage`                                                                                                          |
| Products list + product create and edit pages                              | `catalog:manage`                                                                                                            |
| `createProductAction`                                                      | `catalog:manage`                                                                                                            |
| `updateProductAction` / `archiveProductAction` (ISS-117)                   | `catalog:manage` (throws `Forbidden` before any mutation)                                                                   |
| Orders list + order detail page                                            | `orders:view_all`                                                                                                           |
| `assignOrderAction`                                                        | `orders:assign`                                                                                                             |
| `updateOrderStatusAction` (fulfill / cancel)                               | `orders:update_assigned` (admin holds it; collaborators only on assigned orders)                                            |
| Users page + `updateUserRoleAction`                                        | `users:manage`                                                                                                              |
| Sessions page + `assignBookingAction` (ISS-117)                            | `bookings:manage_all` (reassign target must be an **active** user with role `collaborator`)                                 |
| Customers list + detail (ISS-117)                                          | `users:manage`                                                                                                              |
| Jobs page + `drainJobsAction` + `retryJobAction` (ISS-117)                 | `jobs:manage`                                                                                                               |
| Deliverables list + presigned link action (ISS-117)                        | `orders:view_all` to view; retry button additionally requires `jobs:manage`                                                 |
| Newsletter list + CSV export route (ISS-117)                               | `users:manage` (route returns `403`, not a redirect)                                                                        |
| Collaborator views (`my-*` pages, collaborator dashboard branch)           | scoped queries; **no monetary fields** — `OperationalAssignedOrder` excludes totals by construction (ISS-117 DASH-P1-AC-05) |

Denied behavior: pages `redirect()` to `/${locale}/admin` (or `/login` when
unauthenticated); server actions throw `Error("Forbidden: …")` before touching the
database. Regression guard: `tests/integration/admin-actions.test.ts`.

## Surfaces (ISS-117 Phase 1 — shipped)

- **Dashboard** (`/admin`): admin branch adds low-stock and failed-jobs KPIs and a
  today's-sessions counter; the inventory table highlights rows at or below
  `storeConfig.inventory.lowStockThreshold` (`src/config/store.config.ts`, default 5).
- **Products list** (`/admin/products`): search (title/slug), filter by productType
  and archive state, per-product stock badge with low-stock highlight, links to edit.
- **Product create** (`/admin/products/new`): `catalog:manage` is checked before the
  category query and again in the action. The form submits type and category, a single
  variant with initial stock, and optional JSON attributes, metadata, images and
  purchase-time options. Malformed JSON or schema-invalid content redirects with
  `invalid_input`; unique slug/SKU conflicts retain the `duplicate_slug` redirect.
  Booking-specific duration, buffer and assignee configuration are not supplied here.
- **Product edit** (`/admin/products/[id]/edit`): tab container —
  _Details_ edits scalars + attributes + variants + customization options
  (ISS-113/115 fields) and posts nested `variants`/`options`/`attributes` JSON to
  `updateProductAction`; _Prompts_ (ISS-116) renders the 5 deterministic marketing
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

## Surfaces (ISS-117 Phase 2/3 — shipped)

- **Sessions** (`/admin/sessions`, DASH-P2-AC-01): upcoming/past/all tabs plus
  filters (collaborator, status, from/to dates) submitted as a GET form. Each row
  shows booking number, customer, collaborator (joined from `users.email`), and the
  scheduled window; the assign form reassigns through `assignBookingAction`
  (revalidation hits both `/admin/sessions` and `/admin/my-sessions`), and the
  status control lets admins correct a session. Jitsi `meetingUrl` and
  `voiceOnlyUrl` are copyable per row. `/admin/bookings` now redirects here so old
  links keep working. The `bookings` table has no monetary columns — revenue
  opacity holds by construction (DASH-P23-AC-04).
- **Customers** (`/admin/customers` + `/admin/customers/[id]`, DASH-P2-AC-02):
  email search over `role = 'customer'`; the detail page is a **support lookup** —
  contact card, order history (admin-only `formatMoney` totals, linking to order
  detail), session history, and per-order deliverables status. No analytics
  surfaces: no charts, no aggregates beyond counts of their own rows.
- **Jobs** (`/admin/jobs`, DASH-P3-AC-01): read-only queue health — pending /
  processing / failed counts per queue, recent jobs, and a failed-jobs table with
  the last error. Retry (`retryJobAction`) re-enqueues a **fresh pending row**
  through the existing `jobService.enqueue(queue, name, payload)`; no new queue
  semantics are introduced, and the original failed row is retained for audit.
  Retry of a non-failed job is rejected.
- **Deliverables** (`/admin/deliverables`, DASH-P3-AC-02): per-deliverable status
  (order, title, storage path, size) with a lazily fetched presigned download URL
  (`getDeliverableDownloadUrlAction` — the URL is never server-rendered because it
  expires) and a re-enqueue control for failed generation, gated on `jobs:manage`.
- **Newsletter** (`/admin/newsletter`, DASH-P3-AC-03): subscriber list (email,
  source, subscribed-at) with a total count and a CSV export. The export is a
  locale-scoped route handler (`/[locale]/admin/newsletter/export`) that streams
  `text/csv` in 64 KiB chunks from the pure serializer
  `src/modules/marketing/newsletter-csv.ts` (RFC 4180: CRLF, quote/double-quote,
  ISO timestamps). One-click unsubscribe remains out of scope for v1; removal is
  manual SQL until then (see `PAGES_SPEC.md` §6.4).

## Surfaces (planned — later phases)

- Dashboard home, customer, and deliverables refinements beyond the v1 scope —
  see ISS-117 out-of-scope list (store settings UI, discounts engine, shipping
  zones, analytics beyond dashboard basics, webhook event log viewer, bulk ops /
  CSV import, activity log).

## Owner legal workflow (ISS-126)

- `/{locale}/admin/settings/legal` has Identity, Jurisdiction, Documents and
  Readiness tabs. `/{locale}/admin/compliance` is owner-only/read-only with edit
  links. Neither route relies on the layout guard; nonowners get 404/parent
  login redirection. Server actions throw Forbidden before input/data access.
- The actor comes from the live session, never a form role/ID. Identity inputs
  are bounded/Zod-validated against active-pack requirements; business identity
  before/after is audited. Settings revision prevents stale writes across tabs.
- Base is permanent; Mexico is opt-in, Spanish-primary with ten inserted draft
  overrides. Disable restores base without deleting edits/history. Demo/live
  mode is stored in DB; changing it does not publish.
- Documents use plain title/summary/sections, unique section IDs and an unsaved
  escaped preview. Save always creates a draft and resets review; live reads
  retain the last publication. Publishing the saved version requires explicit
  owner attestation and clean identity/copy/tokens, then appends immutable history.
  Archive withdraws without deletion and appends an immutable withdrawal boundary.
  The archived editor exposes **Restore to draft** (CAS, incremented version,
  cleared review, `legal.restore` audit). It cannot silently revive withdrawn
  content: explicitly review/publish a new version afterward. Every transition
  writes a body-free hash/metadata audit in the same transaction. Pre-revision
  archives receive their boundary during restore; no manual SQL repair is needed.
- Reload/reconcile on conflict. History has no mutation controls. Successful
  writes invalidate `legal` and both owner pages. Readiness uses the same uncached
  both-locale evaluator as CLI; technical check details match the report.

Guide: `docs/guides/LEGAL-COMPLIANCE.md`. Tests: `legal-admin`,
`checkout-consent`, `legal-release` integration and `legal-owner` browser spec.

## List pagination and states (ISS-203 AC-02)

Full admin browse lists use server-side 25-row windows plus one next-page
lookahead, with unique sort tie-breakers. Products/orders apply search and
filters in SQL before the window. Pagination links preserve locale and applied
filters; filter forms/tabs restart at page 1. Out-of-range pages remain empty
with a previous link. Multiple lists have independent query parameters:
`failedPage`/`page` for jobs and deliverables, and
`ordersPage`/`sessionsPage`/`filesPage` for customer histories.

Routes choose windows, query/state behavior and `AdminDataTable.footer` nodes;
surfaces remain presentation-only. Scoped loading plus query-keyed Suspense
shows pending states on navigation. Query failures propagate to the admin
error boundary with generic copy and retry; failures never masquerade as empty
results. Root admin loading is deliberately avoided so unrelated owner-only
routes retain their non-streamed denial status.

Bounded previews (dashboard 20, ranked top spenders 5), complete single-order
constituents and finite editors are explicit exceptions, not silently capped
browse histories. See the [complete list inventory](../planning/ISS-203-LIST-INVENTORY.md)
and [per-route verification](../planning/ISS-203-CLOSEOUT-REVIEW.md).
