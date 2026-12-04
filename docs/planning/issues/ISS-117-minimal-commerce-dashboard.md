# ISS-117: Minimal Commerce Dashboard (Phased)

- **Status**: Done — Phase 1 (PR #43, run 47270504452); Phases 2–3 (PR #45, run 47284592120). Issue closure deferred to maintainer.
- **Epic**: `EPIC-011`
- **Priority**: P1 (High)
- **Labels**: `admin`, `rbac`, `security`, `feature`
- **Depends on**: ISS-104 (theming live), ISS-113/115 (product edit consumes new fields), ISS-114 (Phase 3 newsletter viewer)
- **Blocks**: ISS-116 (Prompts tab requires the Phase 1 product edit screen)

## Problem
The backoffice today is a shell with a product creator, a collaborator
operational-only view, and scattered actions with no screens. There is no
product list/edit, no order management, no inventory surface, no sessions
management, no customer lookup, no dashboard home, and no visibility into
the jobs queue, deliverables, or newsletter subscribers. A merchant cannot
run daily operations without SQL.

## Current-state audit (2026-12-03, main @ 495a061) — RE-BASELINE

The Problem statement above reflects the audit this spec was written from. The backoffice has
moved since; the plan below is scoped against **today's** tree (12 admin route files):

| Surface | State today | Gap vs. this spec |
|---|---|---|
| `admin/layout.tsx` | Server-side guard: `getCurrentUser()` + `can(role, "portal:access")` — the "unsigned role cookie" defect named in the Security section **no longer exists** (verified 2026-12-03) | Keep per-page/per-action checks; the defect-closure AC becomes a regression-guard AC |
| `admin/page.tsx` (dashboard home) | Exists (204 lines), role-branched; collaborator branch explicitly shows **zero revenue** | Extend: low-stock count (threshold from `store.config.ts`), failed-jobs count, today's sessions |
| `admin/orders/page.tsx` | Exists: list + status/assign actions (`portal.ts`) | Add **order detail** `[orderNumber]`: immutable snapshots incl. `options_snapshot` (ISS-115), addresses, payment status, linked booking; fulfill/cancel actions here |
| `admin/inventory/page.tsx` | Exists: per-variant adjust via `adjustInventoryAction` | Low-stock highlight + threshold constant |
| `admin/jobs/page.tsx` | Exists: queue list + `drainJobsAction` | Retry button per failed job (re-enqueue, no new queue semantics) |
| `admin/products/new` | Creator exists (`createProductAction`) | **Product list + `[id]/edit` missing** — the P1 core gap; edit screen must carry the tab container ISS-116 needs and cover ISS-113/115 fields (`compareAtPriceInCents`, `weightGrams`, `dimensionsJson`, `attributes`, options) |
| `admin/bookings`, `my-*` | Collaborator/booking surfaces exist | Sessions **management** (assign/reassign list) still missing (P2) |
| Customers / newsletter / deliverables | Absent | P2/P3 as specified (newsletter viewer needs the ISS-114 table) |

**Net effect:** Phase 1 shrinks to product list/edit + order detail + dashboard/inventory
enrichment + authz regression guards; Phases 2-3 stand as written (minus already-present
jobs list plumbing).

## Security & RBAC requirements (hard constraints)
1. **Server-side authz on every admin page and action**: every
   `src/app/[locale]/admin/**` page and every admin server action MUST call
   `getCurrentUser()` and the capability check server-side. The defect originally named here
   (admin layout trusting the unsigned role cookie) was fixed before this re-baseline — the
   layout now resolves the real user (`admin/layout.tsx:17`, verified 2026-12-03). The
   requirement stands and gains a regression-guard AC: layout-cookie trust must never return,
   and every new screen/action ships with its own server-side check.
2. **Revenue opacity for collaborators**: the collaborator variant of the
   dashboard home and any order/session list MUST exclude
   `totalInCents`/`subtotalInCents` and all monetary aggregates. Queries
   reuse `src/modules/collaborators/service.ts` scoping; do not duplicate.
3. **No secrets in UI**: webhook secrets, provider keys, and cron secrets are
   never rendered. Job/deliverable viewers show status and payload metadata,
   not raw payloads containing PII or credentials.
4. Existing integration coverage for collaborator isolation
   (`tests/integration/collaborators.test.ts`) must stay green and be extended
   to new admin surfaces.

## Phase 1 — Operational core (blocks ISS-116)
**Scope:**
- **Orders** (`/[locale]/admin/orders` + `[orderNumber]`): list with status
  filter + search (order number, customer email); detail renders immutable
  snapshots (`productTitle`, `variantName`, `sku`, `unitPriceInCents`,
  quantity, totals), address snapshot, payment status/provider, linked
  booking when present. Actions: mark fulfilled, cancel (manual refund =
  link/instructions to provider dashboard — no refund API wiring).
- **Products** (`/[locale]/admin/products` + `[id]/edit`): list with search,
  filter by `productType` / `isArchived`, stock badge per variant; edit screen
  covers all current fields and the ISS-113/115 additions as they exist at
  implementation time (`compareAtPriceInCents`, `weightGrams`,
  `dimensionsJson`, `attributes`, options). Tab container so ISS-116 can add
  "Prompts" without layout surgery.
- **Inventory** (`/[locale]/admin/inventory`): per-variant table
  (`totalStock`/`reservedStock`/`availableStock` from `inventory_levels`),
  inline adjust wired to the existing `adjustInventoryAction`, low-stock
  highlight (threshold constant in `store.config.ts`, not hardcoded).
- **Dashboard home** (`/[locale]/admin`): admin variant — revenue last 30d,
  orders by status, today's sessions, low-stock count, failed-jobs count.
  Collaborator variant — my next sessions, my open assigned orders, zero
  revenue.

**Acceptance (Phase 1):**
- [x] **DASH-P1-AC-01**: Every admin page/action passes through server-side
      `getCurrentUser()` + capability check; layout-cookie trust stays removed (regression
      guard: the layout resolves the session user, and an integration test asserts anonymous
      + collaborator denial on the new screens).
- [x] **DASH-P1-AC-02**: Admin can find, view, fulfill, and cancel an order end-to-end via UI,
      including the new order detail page rendering immutable snapshots (line items with
      `options_snapshot` per ISS-115, addresses, payment status/provider, linked booking).
- [x] **DASH-P1-AC-03**: Admin can list, edit, and save a product (incl. archive toggle) via
      UI; the edit screen covers all current fields and the ISS-113/115 additions that exist
      at implementation time, and ships the tab container ISS-116 requires.
- [x] **DASH-P1-AC-04**: Inventory adjustment persists and reflects on PDP availability;
      low-stock highlight uses a `store.config.ts` threshold constant (not hardcoded).
- [x] **DASH-P1-AC-05**: Dashboard home: admin variant adds low-stock count + failed-jobs
      count + today's sessions to the existing metrics; collaborator variant shows zero
      monetary values (unit + integration proof, extended to every new surface).
- [x] **DASH-P1-AC-06**: New i18n keys in both `en.json`/`es-MX.json` (ISS-106 scanner green).

## Phase 2 — Relationships
- **Sessions** (`/[locale]/admin/sessions`): upcoming/past list, filter by
  collaborator/status/date; assign/reassign via existing
  `AdminBookingActions`; Jitsi link + voice-only fallback copy buttons.
- **Customers** (`/[locale]/admin/customers` + `[id]`): list + detail with
  contact, order history, session history, deliverables status. Lookup for
  support; no analytics.

## Phase 3 — Ops visibility
- **Jobs** (`/[locale]/admin/jobs`): read-only queue health — pending /
  processing / failed counts per queue, failed job list with last error and
  retry button (re-enqueue via existing jobs service; no new queue
  semantics). The list + drain already exist; add counts + retry.
- **Deliverables** (`/[locale]/admin/deliverables`): per-order deliverable
  status, presigned download link, re-enqueue on failure.
- **Newsletter** (`/[locale]/admin/newsletter`): subscriber list + CSV export
  (server route streaming `text/csv`). Requires ISS-114 table.

**Acceptance (Phases 2-3):**
- [x] **DASH-P2-AC-01**: Sessions list with filters; assign/reassign via existing
      `AdminBookingActions`; Jitsi + voice-only links copyable.
      *(Note: the spec names `AdminBookingActions`, which never existed in `src`.
      Implemented `assignBookingAction` in the existing booking action layer
      `src/app/actions/portal.ts` instead — same layer, no new service semantics.)*
- [x] **DASH-P2-AC-02**: Customer lookup (list + detail: contact, order history, session
      history, deliverables status); no analytics.
- [x] **DASH-P3-AC-01**: Jobs screen shows per-queue counts and per-failed-job retry that
      re-enqueues through the existing jobs service.
- [x] **DASH-P3-AC-02**: Deliverables viewer shows status + presigned links + re-enqueue.
- [x] **DASH-P3-AC-03**: Newsletter viewer lists subscribers and streams a CSV export
      (server route, `text/csv`); requires the ISS-114 table.
- [x] **DASH-P23-AC-04**: Collaborator revenue opacity holds on every new list/detail
      surface (monetary fields absent at the query/projection level, integration-proven).

## Explicitly out of scope (v1)
Store settings UI (stays in `store.config.ts`), discounts engine, shipping
zones/rates, analytics beyond dashboard basics, webhook event log viewer,
bulk operations / CSV import, activity log.

## Tests
- Unit: low-stock computation, dashboard metric queries (mocked), CSV
  serializer, RBAC capability assertions for each new action.
- Integration: order fulfill/cancel persistence; product edit round-trip;
  inventory adjust via action; collaborator isolation on home/orders/sessions
  (monetary fields absent); jobs retry re-enqueue.
- E2E: admin logs in → dashboard → edits product → adjusts inventory → views
  order. Collaborator logs in → sees operational-only home.

## Verification
~~~bash
npm run typecheck && npm run lint
npm run test:unit && npm run test:integration && npm run test:e2e
bash scripts/verify.sh
~~~

## Doc-Touch (ADR-030)
New `docs/specs/ADMIN_SPEC.md`; update `docs/architecture/DOMAIN-MAP.md`,
`docs/security/SECURITY.md` (authz regression guard + revenue opacity),
`docs/operations/OPERATIONS.md`, README — same commit per phase.

## Dependency status (2026-12-03)

- ISS-104 (theming): **landed** (GitHub #5 closed; screens/slots live — spec file status is
  stale, reconciliation tracked in the EPIC-010 plan).
- ISS-113: **Done** (#14 closed, PR #36) — edit screen consumes sale/logistics/attributes.
- ISS-115: **Done** (#38 merged, run 47095357863) — order detail must render
  `options_snapshot`; edit screen covers customization options.
- ISS-114: **landed** (PR #42 merged) — the `newsletterSubscribers` table the Phase 3
  viewer depends on is live in `src/infrastructure/db/schema.ts`.
- **Blocks**: ISS-116 (Prompts tab needs the Phase 1 edit screen + tab container).

## Required evidence (per EVIDENCE-STANDARD)

Per phase: CI run URL with all six gates ✓; integration assertions for collaborator revenue
opacity (field-absence checks, not screenshots); E2E admin journey step ✓; `ADMIN_SPEC.md`
diff in the same commit.

### Evidence — Phase 1 (recorded 2026-12-04)
- **CI**: run [47270504452](https://github.com/jtanori/com/actions/runs/47270504452) on PR #43 —
  all six steps `success` (Gate 4 integration on live Postgres/MinIO/Mailpit; Gate 6 Playwright).
  Local gates: typecheck ✓, lint ✓, unit 147/147 ✓, production build ✓ (all new admin routes
  registered as dynamic `ƒ`).
- **AC-01**: per-page/action `getCurrentUser()` + `can(...)` on every new surface; regression
  guards: `tests/integration/admin-rbac.test.ts` (collaborator + anonymous denial on product
  actions), `tests/integration/admin-orders.test.ts` (order-action denials), and the
  collaborator-denial E2E in `tests/e2e/admin-product-prompts.spec.ts`.
  *(Both integration files were later consolidated into
  `tests/integration/admin-actions.test.ts` — the vitest forks pool runs non-isolated, and
  three separate files mocking `@/modules/auth/service` corrupted each other's module
  registry in full-suite runs.)*
- **AC-02**: `/admin/orders/[orderNumber]` renders the immutable snapshot (line items with
  `options_snapshot`, address snapshots, payment records, linked bookings) + fulfill/cancel/
  assign. `tests/e2e/admin-order-detail.spec.ts` proves find → view → fulfill → cancel through
  the UI; `tests/integration/admin-orders.test.ts` proves status persistence on a real order.
- **AC-03**: `/admin/products` list + `/admin/products/[id]/edit` with the Details | Prompts
  tab container; archive toggle on the edit form; round-trip integration test (scalars update,
  variant price updates, omitted variants deactivated — never deleted).
- **AC-04**: `adjustInventoryAction` persists (existing action, `inventory.test.ts` green);
  low-stock highlight reads `storeConfig.inventory.lowStockThreshold` (dashboard KPI + row
  highlight + products-list badges) — nothing hardcoded.
- **AC-05**: dashboard admin branch adds low-stock count, failed-jobs count, and today's
  sessions; collaborator zero-money holds at the query level (`OperationalAssignedOrder`
  selects no monetary columns; `collaborators.test.ts` green) and the new screens are
  capability-gated so collaborators cannot reach them at all.
- **AC-06**: 93 new `Admin` keys in both `messages/en.json` and `messages/es-MX.json`;
  ISS-106 scanner green (Gate 3).

### Evidence — Phases 2/3 (recorded 2026-12-04)
- **CI**: run [47284592120](https://github.com/jtanori/com/actions/runs/47284592120) on PR #45 —
  all steps `success`, incl. Gate 4 live integration (Postgres/MinIO/Mailpit containers) and
  Gate 6 Playwright (new `tests/e2e/admin-ops.spec.ts`).
- **Local gates**: typecheck ✓, lint ✓, unit 166/166 (29 files, incl. ISS-106 scanner +
  `tests/unit/newsletter-csv.test.ts` 6/6), integration `tests/integration/admin-actions.test.ts`
  15/15 against real PostgreSQL (the only local integration failures are the seven
  MinIO/Mailpit-dependent files — `ECONNREFUSED :9002` in this sandbox; CI runs them on live
  services, confirmed green in run 47284592120).
- **DASH-P2-AC-01** (sessions): `/admin/sessions` — upcoming/past/all tabs + collaborator/
  status/date-range GET filters; per-row assign form (`assignBookingAction`, revalidation of
  `/admin/sessions` + `/admin/my-sessions`), status correction, and copy buttons for
  `meetingUrl` + `voiceOnlyUrl`. `assignBookingAction` requires `bookings:manage_all` and an
  **active** user with role `collaborator` as target. `/admin/bookings` redirects here.
  Integration: reassign persists; non-collaborator target rejected; anonymous denied with the
  row unchanged.
- **DASH-P2-AC-02** (customers): `/admin/customers` (email search over `role='customer'`) +
  `/admin/customers/[id]` (contact card, order history with admin-only money formatting,
  session history, per-order deliverables status). Support lookup only — no charts, no
  aggregates beyond row counts. Guarded by `users:manage`.
- **DASH-P3-AC-01** (jobs): `/admin/jobs` adds per-queue pending/processing/failed counts and
  a failed-jobs table (last error + retry). `retryJobAction` (`jobs:manage`) re-enqueues a
  fresh pending row via the existing `jobService.enqueue(queue, name, payload)`; the original
  failed row is retained for audit; non-failed jobs rejected. Integration: re-enqueue payload/
  queue/attempts verified on a real DB row; collaborator + anonymous denied with status
  unchanged.
- **DASH-P3-AC-02** (deliverables): `/admin/deliverables` — per-deliverable status with a
  lazily fetched presigned URL (`getDeliverableDownloadUrlAction`; never server-rendered,
  since links expire) and re-enqueue for failures gated on `jobs:manage`.
- **DASH-P3-AC-03** (newsletter): `/admin/newsletter` list + count; export at
  `/[locale]/admin/newsletter/export` streams `text/csv` (64 KiB `ReadableStream` chunks)
  from the pure RFC 4180 serializer `src/modules/marketing/newsletter-csv.ts`; `403` for
  collaborators/anonymous (integration-proven on the real route handler); `users:manage`.
- **DASH-P23-AC-04** (revenue opacity): sessions join no monetary columns (`bookings` has
  none); customers/jobs/deliverables/newsletter select no totals; every route redirects
  collaborators to `/admin` before rendering. Proven by the collaborator-denial loop over all
  five routes in `tests/e2e/admin-ops.spec.ts` and the action-level denials in
  `tests/integration/admin-actions.test.ts`.
- **i18n**: 66 new `Admin` keys merged into both locales (196 total each); ISS-106 scanner
  green.
- **Doc-Touch (ADR-030)**: `docs/specs/ADMIN_SPEC.md` (access table + shipped Phase 2/3
  surfaces) and `docs/security/SECURITY.md` (new capability guards, CSV-route 403, revenue
  opacity extension) updated in the same commit.

## Completion checklist

- [x] Phase 1 merged (DASH-P1-AC-01..06 evidenced) — unblocks ISS-116.
- [x] Phase 2 done (DASH-P2-AC-01/02) — PR #45, run 47284592120.
- [x] Phase 3 done (DASH-P3-AC-01..03; newsletter unblocked by ISS-114/PR #42) — PR #45.
- [x] `ADMIN_SPEC.md` + Doc-Touch rows updated per phase (Phase 1 rows landed in PR #43;
      Phase 2/3 rows in the Phases 2/3 commit).
- [x] Spec flipped to Done for Phase 1 with CI run URL (run 47270504452, PR #43).
- [ ] GitHub #19 **closed** — deferred to the maintainer (standing order: agent does not close issues; sandbox token gets 403 on issue writes). All Phase 1–3 ACs are now implemented and CI-evidenced; closing is the only remaining step.
