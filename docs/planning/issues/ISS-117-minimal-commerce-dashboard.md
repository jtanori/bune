# ISS-117: Minimal Commerce Dashboard (Phased)

- **Status**: Open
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

## Security & RBAC requirements (hard constraints)
1. **Server-side authz on every admin page and action**: every
   `src/app/[locale]/admin/**` page and every admin server action MUST call
   `getCurrentUser()` and the capability check server-side. The known defect
   (admin layout trusting the unsigned role cookie) must be closed here, not
   documented around: the layout guard alone is not authorization.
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
- [ ] Every admin page/action passes through server-side `getCurrentUser()` +
      capability check; layout-cookie trust removed or demoted to pure UI
      convenience with zero authz weight.
- [ ] Admin can find, view, fulfill, and cancel an order end-to-end via UI.
- [ ] Admin can list, edit, and save a product (incl. archive toggle) via UI.
- [ ] Inventory adjustment persists and reflects on PDP availability.
- [ ] Collaborator home shows zero monetary values (unit + integration proof).
- [ ] New i18n keys in both `en.json`/`es-MX.json` (ISS-106 scanner green).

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
  semantics).
- **Deliverables** (`/[locale]/admin/deliverables`): per-order deliverable
  status, presigned download link, re-enqueue on failure.
- **Newsletter** (`/[locale]/admin/newsletter`): subscriber list + CSV export
  (server route streaming `text/csv`). Requires ISS-114 table.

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
`docs/security/SECURITY.md` (cookie-guard fix + revenue opacity),
`docs/operations/OPERATIONS.md`, README — same commit per phase.
