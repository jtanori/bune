# GH-215 — Admin sidebar hierarchy and ordering — implementation plan

> **Plan, not a status mirror.** GitHub issue [#215](https://github.com/jtanori/com/issues/215)
> is the record for scope and acceptance criteria. This file is the step-by-step
> implementation plan and is updated only while #215 is open (ADR-037).

- **Issue:** #215
- **Priority:** P1 — daily admin navigation
- **Subsystem:** `src/app/[locale]/admin/layout.tsx`,
  `src/components/surfaces/admin`, `messages/*`, admin E2E
- **Depends on:** none
- **Related:** #216 (conditional reservation visibility). This issue does not add
  feature flags.

## 1. Outcome

The admin sidebar is grouped and ordered by operational relevance. Products and
Inventory are immediately below Dashboard, low-frequency system screens are
grouped and collapsible, and the current route is visibly and programmatically
marked on desktop and mobile.

## 2. Current state (verified)

| Fact                                                                                                                                      | Evidence                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Order is the array order in the layout                                                                                                    | `src/app/[locale]/admin/layout.tsx` 65–119                          |
| Primary: Dashboard, My Sessions, My Orders, My Calendar, My Profile                                                                       | `layout.tsx` 65–71                                                  |
| Operations: Recent Orders, Sessions, Customers, Users & Roles, Contact, Privacy requests, Jobs Queue, Deliverables, Newsletter, LLM Costs | `layout.tsx` 75–88                                                  |
| Catalog: Products, Inventory, + New Product, concatenated after operations                                                                | `layout.tsx` 90–96, 119                                             |
| Owner secondary: Setup, Configuration, Legal settings, Compliance                                                                         | `layout.tsx` 100–117; `admin-shell.tsx` 208–219                     |
| The shell supports icons, badges, `current`, but the layout supplies no icons and never sets `current`                                    | `admin-surface-contract.ts` 53–81; `admin-shell.tsx` 46–55, 111–129 |
| Only two visual groups exist: primary list and owner secondary                                                                            | `admin-shell.tsx` 201–219                                           |
| A prior audit proposes Catalog / Sales / Operations / System groups                                                                       | `docs/planning/DASHBOARD-AUDIT.md` 466–483                          |
| No spec fixes the current order                                                                                                           | `docs/specs/ADMIN_SPEC.md` 227–242                                  |

## 3. Target hierarchy

| Order | Group                         | Items                                                                               | Visibility                       |
| ----- | ----------------------------- | ----------------------------------------------------------------------------------- | -------------------------------- |
| 1     | **Overview**                  | Dashboard                                                                           | Every portal user                |
| 2     | **Catalog**                   | Products, Inventory Management, + New Product                                       | Staff (`catalog:manage` pages)   |
| 3     | **Sales & Bookings**          | Recent Orders, Sessions (staff); My Sessions, My Orders, My Calendar (collaborator) | Staff and collaborators as today |
| 4     | **Customers & Communication** | Customers, Users & Roles, Contact, Newsletter                                       | Staff                            |
| 5     | **Operations** (collapsible)  | Deliverables, Jobs Queue, Privacy requests, LLM Costs                               | Staff                            |
| 6     | **Account**                   | My Profile                                                                          | Every portal user                |
| 7     | **Owner** (secondary)         | Setup, Configuration, Legal settings, Compliance                                    | Owner (`legal:manage`)           |

Rules:

- Catalog is intentionally **above** sales/operations; products are the primary
  catalog work.
- `My Profile` moves out of the top group into Account; it is maintenance, not
  daily work.
- Operations is collapsible and opens automatically when one of its routes is
  active. No link is removed or hidden from a role that could already see it.
- Owner stays in the secondary list so the governance links remain visually
  separate.

## 4. Contract changes (additive)

```ts
// src/components/surfaces/admin/admin-surface-contract.ts
export interface AdminNavigationGroup {
  id: string; // stable: overview, catalog, sales, …
  label: string; // translated, rendered as the group heading
  items: readonly AdminNavigationItem[];
  collapsible?: boolean;
  defaultOpen?: boolean;
}

export interface AdminShellProps {
  // existing props stay
  navigationGroups?: readonly AdminNavigationGroup[];
}
```

- If `navigationGroups` is provided, render those; otherwise keep the existing
  `navigation`/`secondaryNavigation` behavior so older callers/tests do not
  break.
- The shell remains presentation-only: it receives filtered items and never
  inspects a role or fetches. Authorization stays in the server layout.
- Add stable test ids: `nav-group-overview`, `nav-group-catalog`, …; keep the
  existing `nav-products`, `nav-inventory`, `nav-sessions`, `nav-contact`,
  `nav-privacy`, `nav-llm-costs`, `nav-setup`, `nav-configuration`, `nav-legal`,
  `nav-compliance` on the links.

## 5. Active state

- Extract the link list into a client component:
  `src/components/surfaces/admin/admin-navigation.tsx` (`"use client"`).
  It receives the filtered groups and uses `usePathname()` from
  `next/navigation` to compute `current`.
- Pure helper `selectCurrentNavHref(pathname: string, hrefs: readonly string[]): string | null`
  (or `isNavItemActive` plus a longest-match pass):
  - normalize trailing slashes; ignore query strings;
  - dashboard `/{locale}/admin` matches only the exact path (not every child);
  - other items match exact or `href + "/"` prefixes;
  - **select only the longest matching href**, so `/admin/products/new` marks
    `+ New Product` and not `Products`; `/admin/products` marks Products.
- Unit tests include the overlapping `products` / `products/new` case.
- The server layout still builds the groups, filters by role/capability, and
  passes them. The client component never receives hidden items.
- `AdminShell` renders the client component for the desktop sidebar and the
  mobile rail; the rail keeps the `-rail` test-id suffix.

## 6. Icons

- Add `src/components/surfaces/admin/admin-nav-icons.tsx` with a small local
  inline-SVG set: overview/grid, catalog/box, sales/receipt, customers/users,
  operations/sliders, account/user, owner/shield, plus calendar/bag/chart where
  useful.
- Every icon: `aria-hidden="true"`, `focusable="false"`, 16×16, `currentColor`.
  No icon library/dependency.
- Group-level icons are enough if item-level icons add noise; the plan uses
  group icons and keeps item labels text-only. (Decide during implementation;
  do not add a dependency.)

## 7. Implementation phases

### Phase 1 — group model and pure ordering

- Add `AdminNavigationGroup` to `admin-surface-contract.ts`.
- Add a pure builder (in the layout or a small module) that returns the groups
  in the target order for the current role. Keep it easy to unit test:
  `buildAdminNavigationGroups({ locale, isStaff, isOwner, tAdmin, tCollab })`.
- Unit test the order and role filtering without rendering.

### Phase 2 — shell rendering

- Update `admin-shell.tsx`:
  - Render a group list when `navigationGroups` is supplied.
  - Render the group label as a non-interactive heading (or `<summary>` for
    collapsible groups).
  - Keep the secondary/owner list separate.
- Keep `NavigationList` markup/test ids accessible; use `<nav aria-label>` per
  region and `<ul>` per group.
- The shell must still have no role prop and no data fetching.

### Phase 3 — client active state

- Add the client navigation component and `isNavItemActive`.
- Replace the shell's direct list rendering with the client component.
- Add unit tests for exact/nested/trailing-slash/query cases.
- Verify the server/client boundary: no functions or server-only values are
  passed to the client component; only serializable items and icons.

### Phase 4 — collapsible Operations

- Use native `<details>/<summary>` for the Operations group.
- `open` when `defaultOpen` or an item is active; otherwise closed.
- Keyboard accessible; no inline script; CSP-safe.
- The mobile rail may render the group expanded (or the same details) — pick
  one and test it; do not nest interactive controls inside a link.

### Phase 5 — layout wiring and i18n

- Rewrite `src/app/[locale]/admin/layout.tsx` to build the groups instead of
  concatenating three arrays.
- Add group label keys to `messages/en.json` and `messages/es-MX.json`
  (`Admin.navOverview`, `navCatalog`, `navSales`, `navCustomers`,
  `navOperations`, `navAccount`, `navOwner`). Run the i18n parity test.
- Keep the existing role predicates (`isStaff`, `can(user.role, "legal:manage")`)
  and the setup badge on `nav-setup`.
- Re-check that collaborator, admin, and owner each see only their existing
  pages.

### Phase 6 — tests and docs

- Unit:
  - group/order builder;
  - `isNavItemActive`;
  - `AdminShell` renders group labels, keeps `current`, and receives no role.
- E2E:
  - admin order: Overview → Catalog → Sales → Customers → Operations → Account;
  - active state on `/admin/products` and `/admin/products/new`;
  - Operations collapsed by default, open when active;
  - collaborator sees Overview, Sales (their items), Account only;
  - owner sees the secondary Owner group and setup badge;
  - mobile rail keeps the same order and `-rail` test ids.
- Update `tests/unit/surfaces/admin-contract.test.tsx` for the group prop.
- Docs: `docs/specs/ADMIN_SPEC.md` (shared surface contract: groups, active
  state, icons), `docs/specs/PAGES_SPEC.md` (portal composition),
  `docs/specs/COMPONENT-CATALOG.md` + `src/components/ui/manifest.ts` if the
  shell contract changes, `docs/planning/DASHBOARD-AUDIT.md` (proposal
  implemented), and `docs/specs/DESIGN-SYSTEM_SPEC.md` if the admin shell
  region contract changes.

## 8. Test matrix

| Layer  | Test                                          | Asserts                                                          |
| ------ | --------------------------------------------- | ---------------------------------------------------------------- |
| Unit   | `tests/unit/surfaces/admin-nav.test.ts`       | Group order, role filtering, exact vs nested active matching.    |
| Unit   | `tests/unit/surfaces/admin-contract.test.tsx` | Shell renders groups/labels, keeps `aria-current`, no role prop. |
| E2E    | `tests/e2e/admin-sidebar.spec.ts`             | Order, active state, collapsible Operations, mobile rail.        |
| E2E    | `tests/e2e/legal-owner.spec.ts` (extend)      | Owner secondary group; admin/collaborator never see it.          |
| E2E    | `tests/e2e/admin-setup-reminder.spec.ts`      | Setup badge unchanged.                                           |
| Static | catalog + design-system audits                | Manifest/catalog fresh; no palette debt.                         |

## 9. Risks

| Risk                                               | Mitigation                                                                            |
| -------------------------------------------------- | ------------------------------------------------------------------------------------- |
| A client component receives non-serializable props | Pass only strings/booleans/serializable icons; unit/E2E render catches it.            |
| Active matching marks `/admin` on every child      | Exact match for the dashboard; prefix match for deeper routes; unit tests.            |
| A role loses a link it could access                | Build groups from the same predicates and arrays as today; E2E per role.              |
| Collapsible group hides the active page            | Open when active; E2E for `/admin/jobs`.                                              |
| Test ids change and break security E2E             | Keep existing link test ids; add group ids only.                                      |
| Shell starts making authorization decisions        | Keep all filtering in the server layout; the shell contract test forbids a role prop. |

## 10. Definition of done

- All `NAV-AC-*` criteria in #215 have evidence.
- The sidebar order and groups match the table, with active state and icons.
- Collaborator/admin/owner visibility is unchanged and tested.
- `npm run catalog:check` and `npm run audit:design-system -- --error` pass.
- `npm run verify` (or focused commands plus CI) is green.
- The PR uses `Closes #215` and includes desktop + mobile screenshots.
