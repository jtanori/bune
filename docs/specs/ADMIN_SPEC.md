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
| Products list + product create, edit, and import pages                     | `catalog:manage`                                                                                                            |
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
| ARCO inbox + `actions/privacy.ts` mutations (ISS-163)                      | `privacy:manage` (admin + owner); page redirects, actions redirect before mutation, and every transition is audited         |
| Collaborator views (`my-*` pages, collaborator dashboard branch)           | scoped queries; **no monetary fields** — `OperationalAssignedOrder` excludes totals by construction (ISS-117 DASH-P1-AC-05) |

Denied behavior: pages `redirect()` to `/${locale}/admin` (or `/login` when
unauthenticated); server actions throw `Error("Forbidden: …")` before touching the
database. Regression guard: `tests/integration/admin-actions.test.ts`.

## Home page featured product (Bune Lite)

Go to **Operations → Configuration → Business** (Operaciones → Configuración → Negocio).
`/{locale}/admin/settings/configuration` requires `settings:manage` (admin or owner)
before loading the picker. This page uses `notFound()` on denial; the settings service rejects
unauthorized writes with `forbidden`. Search title/slug with `heroSearch`; `heroPage` uses the shared bounded
page parser, 25 results and one lookahead. The saved choice stays visible outside the search window.
An unavailable pin is disabled with a warning. Pick another item or **Automatic** and use this
form's save button. The separate Business save excludes the pin. One selection applies to both
locales; product details and photos are edited in the catalog, not here.

`saveSettingsAction` accepts one `storefront.heroProductId` and one `expectedHeroProductId` for a
hero edit, never mixed keys. The settings service checks the actor, UUID or `auto`, expected value
under the configuration row lock and product eligibility in the transaction. Disjoint first saves
merge; an immediate retry of the same valid selection adds no audit entry. A conflicting edit
needs a reload. **Known limit:** the guard compares values, not revisions. A delayed replay after
another editor resets the selection can undo the reset ([F03](../planning/BUNE-RETAIL-STOREFRONT-PLAN.md#required-regression-checks)).

The editor reads `getResolvedSettings({ fresh: true })`. If that fails, neither settings form is
available. Only the public home can substitute Automatic for a failed pin read. A cache failure
after commit is a refresh warning, not a failed write. See [home offers](../domains/catalog-inventory.md#home-offers-bune-lite).

## Surfaces (ISS-117 Phase 1 — shipped)

- **Dashboard** (`/admin`): admin branch adds low-stock and failed-jobs KPIs and a
  today's-sessions counter; the inventory table highlights rows at or below
  `storeConfig.inventory.lowStockThreshold` (`src/config/store.config.ts`, default 5).
- **Products list** (`/admin/products`): search (title/slug), filter by productType
  and archive state, per-product stock badge with low-stock highlight, links to edit.
- **Product import** (`/admin/products/import`): `catalog:manage` plus
  `inventory:manage` when the file creates inventory or changes stock;
  uploads directly to private object storage via `POST /api/v1/admin/products/import/upload`
  (10 MB cap, 10-minute presigned POST policy) and passes `{ objectKey }` for
  CSV/TSV/JSON/NDJSON preview and transactional create/update commit, falling
  back to `multipart/form-data` automatically only for files `<= 4 MB` when
  storage is unavailable. Existing slug/SKU rows update, omitted variants are
  deactivated only after an explicit confirmation, and unknown categories, SKU
  conflicts, invalid rows, and a stale plan hash block the commit; see
  `docs/domains/catalog-inventory.md`.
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
- **Newsletter** (`/admin/newsletter`, DASH-P3-AC-03; lifecycle by ISS-127
  AC-07): subscriber list with **status** (`subscribed` / `unsubscribed`), the
  **consent version** accepted, and both transition timestamps, plus email
  search and status tabs with per-status counts (all / subscribed /
  unsubscribed). The export is a locale-scoped route handler
  (`/[locale]/admin/newsletter/export`) that streams `text/csv` in 64 KiB chunks
  from the pure serializer `src/modules/marketing/newsletter-csv.ts` (RFC 4180:
  CRLF, quote/double-quote, ISO timestamps) with **seven columns**:
  `email,source,status,consent_version,subscribed_at,unsubscribed_at,created_at`.
  The export applies the same `status`/`q` filters as the page, so "everyone who
  unsubscribed" is a filtered download, not a manual hunt. A missing timestamp is
  an empty field, never a fabricated date.
  Unsubscribing is **self-service** now (`/[locale]/unsubscribe` with a signed
  link in every newsletter email); admin removal is no longer required and no row
  is ever deleted.
- **Contact inbox** (`/admin/contact`, ISS-167; consent and acknowledgment by
  ISS-127): the persisted enquiries, with status tabs (open / read / replied /
  spam, spam excluded from the default view), per-status counts, and an empty-
  state classifier that distinguishes "no mail" from "no mail _in this filter_".
  Each row exposes the notification state (`pending` / `notified` / `failed` +
  the recorded error), the visitor-acknowledgment state (`pending` / `sent` /
  `failed` / `disabled`), and the consent version with its acceptance timestamp.
  Actions: status transitions through the state machine (`open → read → replied`,
  `spam` reachable and recoverable), **retry** of a failed store notification
  (this is why the row is written before the mail), and **delete** behind an
  explicit confirmation. Every mutation writes one `admin_audit_log` row; delete
  is audited without the message content. Capability: `contact:manage`.
- **Contact detail and thread** (`/admin/contact/[id]`, ISS-175): full message,
  consent version, delivery/acknowledgment state, status transitions, retry and
  delete; a staff thread with emailed replies and internal notes; assignment to an
  active admin/owner; and free-form tags. Replies are emailed and record the
  provider message id; internal notes are never emailed. Reply, note, assignment,
  and tag changes each write one `admin_audit_log` row. The inbox supports search
  over name/email/subject/body/order number, assignee/tag/date filters, and
  newest/oldest sorting; the query is filter-preserving across pagination and
  export. Bulk actions mark selected rows read/spam, restore them to open, or
  delete them (delete requires the confirmation control); each row keeps its
  own audit entry. Capability: `contact:manage`.
  A retained notification or acknowledgment claim suppresses **Retry** and blocks
  delete; only a terminal failure offers Retry, and retained claims are resolved
  through the audited reconciliation command. During a guarded rollback,
  submissions are stored as pending/unknown with no Retry until the delivery
  freeze is cleared; clearing the freeze alone does not make them retryable, so
  reconcile each frozen row to `failed` first.
- **ARCO inbox** (`/admin/arco`, ISS-163 / ADR-043): records offline/email
  access, rectification, cancellation, and opposition requests; lists the active
  work with status tabs, type filter, per-status counts, and overdue highlighting.
  Rows carry the 20-business-day response anchor, the 15-business-day execution
  anchor, the response summary, and the assigned handler. Allowed transitions:
  `received → in_review`; `in_review → awaiting_subject | resolved`; and
  `awaiting_subject → in_review | resolved`. Any active state may move to
  `rejected` or `cancelled`; resolving or rejecting requires a summary. Every
  mutation writes an audit row with ids/status only — never the request body or
  subject email. The inbox does not display an audit history. Capability:
  `privacy:manage`. Legal-hold controls (`privacy_legal_holds`) land with the
  retention phase.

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
filters; filter forms/tabs restart at page 1. Malformed, repeated, non-positive,
or unsafe page values normalize to page 1. Valid page values beyond
`MAX_PAGE = 40_000` (offset ≤ 999,975) clamp to the cap. At the cap, a
`role="status"` notice replaces Next only when the lookahead proves more rows.
Search/filter controls can reach older rows only when their predicates reduce the
matching set; they are not a universal cap workaround. `/admin/contact` now has
within-status search and assignee/tag/date filters, so a filtered bucket can
reach older rows; an unfiltered status bucket with over one million messages
remains capped. Current paginated views without operator-controlled
search/filter are `/admin/users`, `/admin/inventory`, `/admin/newsletter`,
`/admin/jobs` (recent and failed), `/admin/deliverables` (generated and failed
generations), `/admin/my-orders`, `/admin/my-sessions`, `/admin/my-calendar`
exceptions, and `/admin/customers/[id]` histories. If any such scoped result
needs rows beyond the cap, add a route-owned filter or cursor pagination before
approaching the bound. A request beyond the actual last page but within the cap
shows the ordinary empty state and Previous.
The measured work bound and 13 browse indexes are recorded in
[ADR-039](../adr/ADR-039-admin-pagination-work-bound.md); its PostgreSQL 16.16
benchmark is local evidence, not a production-latency guarantee. Multiple lists
have independent query parameters: `failedPage`/`page` for jobs and
deliverables, and `ordersPage`/`sessionsPage`/`filesPage` for customer histories.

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

## Shared surface and density contract (ISS-203)

`admin/layout.tsx` performs the UI session check and builds navigation from the
current actor's role/capabilities. It renders one `AdminShell` with navigation,
role label, sign-out control and utilities as props. The shell is presentation
only: it does not fetch, authorize, inspect a role, or decide which links are
allowed. Layout props contain filtered links, labels and controls, not the
actor's email/name or customer/order data; the only actor-derived shell display
is the role label. Page data stays in route-owned children. Each page owns its
authorization again before data access.

All 24 admin screen pages use `AdminTemplate`, in the order `page-header` →
optional `toolbar` → `content`; `/admin/bookings` is a redirect-only alias, not
a screen. Create forms and the first-run wizard use the same template while
keeping their route-specific fields and workflow content. No page redeclares
admin shell or navigation chrome.

### Sidebar hierarchy (ISS-215)

The layout groups and orders navigation by operational frequency: **Overview →
Catalog → Sales & Bookings → Customers & Communication → Operations → Account**.
Products and Inventory sit in Catalog immediately after Overview. Operations is
a native `<details>` group that opens when one of its routes is active; owner
governance stays in a labelled secondary group. Configuration is under Operations for users with
`settings:manage`, not hidden behind `legal:manage`. Group labels and icons are
decorative; links keep their stable `nav-*` test ids.

The nav list is the only client component (`admin-nav.tsx`): it reads
`usePathname()` so `aria-current` follows client-side navigation. The layout
still builds and filters every group server-side, and `AdminShell` remains
presentation-only. The admin `Sessions` screen is in Sales & Bookings and keeps
its existing capability gate; a user's booking preference does not remove it for
staff.

**Per-user booking preference (ISS-216).** The existing
`collaborator_profiles.is_accepting_bookings` flag is read for the current user.
When it is off, the layout hides **My Sessions** and **My Calendar** and the
collaborator dashboard hides its booking cards; those routes redirect. The staff
**Sessions** screen, admin dashboard KPIs, and owner links stay for staff. The
preference is per user, not an `app_settings`/env global, and My Profile remains
reachable so the user can turn it back on.

`AdminPageHeader` owns the standard page heading and breadcrumbs. Lists use
`AdminFilterBar` for route-owned GET filters, `AdminDataTable` for the semantic
table/row/empty/footer structure, and `AdminEmptyState` for a successful empty
result with an optional next action. Grouped forms can use `AdminFormSection`;
dashboards use `AdminStatCard` and `AdminStatusBadge`. `AdminStateRegion` presents
route-supplied loading, empty, error and unauthorized states. Retry actions
re-run the server query; surfaces never fetch or make an error look like an
empty list.

Density is global, not a per-page prop: the locale root renders
`<html data-density="comfortable|compact">`, the topbar `DensitySwitch` updates
the root attribute and persists the `commerce_theme_density` cookie, and
component geometry tokens respond to that attribute. The browser contract in
`tests/e2e/admin.spec.ts` clicks Compact, checks the root attribute and cookie,
then reloads to prove the choice persists; `theme-token-contract.spec.ts` checks
token geometry under the compact value.

Account pages use `AccountSurface` and auth pages use `AuthTemplate` where their
structure is shared; neither inherits admin chrome. Collaborator revenue
opacity remains a route/service DTO invariant: no surface contract accepts or
adds `totalInCents`/`subtotalInCents`.
