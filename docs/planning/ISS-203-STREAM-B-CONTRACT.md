# ISS-203 — Stream B contract (admin + account surfaces)

**Status:** Stream B implementation is merged. The combined closeout review (2026-12-08) finds AC-02 incomplete; see [`ISS-203-CLOSEOUT-REVIEW.md`](./ISS-203-CLOSEOUT-REVIEW.md) for current evidence and the remediation plan. The overall issue is not ready to close.
**Contract:** frozen 2026-12-06; Stream B migration + tests landed in PR #134.
**Issue:** [`ISS-203-admin-surface-contracts.md`](./issues/ISS-203-admin-surface-contracts.md) (GitHub #109)
**Standard:** [`DESIGN-SYSTEM-SPEC.md`](../specs/DESIGN-SYSTEM_SPEC.md) §5.2, §5.3, §5.4, §5.6
**Sibling stream:** `ISS-202` (Stream A: `login`, `register`, `admin/setup`, `admin/products/new`, `product-details-form`) was outside the original Stream B diff and landed later in PR #138. Its current combined AC-06 status is recorded in the closeout review; the original Stream B palette baseline below is historical.

---

## 1. What was agreed (binding, 2026-12-06)

The props below are frozen. Any widening is additive, documented here, and
recorded in §4.

```ts
type SurfaceState = "ready" | "loading" | "empty" | "error" | "unauthorized";

interface SurfaceStateProps {
  state?: SurfaceState;
  children: React.ReactNode;
  stateContent?: Partial<Record<SurfaceState, React.ReactNode>>;
}

interface AdminNavigationItem {
  href: string; // locale-aware; built by the layout
  label: string; // translated by the layout, never in a surface
  current?: boolean;
  icon?: React.ReactNode;
  testId?: string;
  // Additive, presentation-only (ISS-216). The layout computes the state and
  // the shell renders it; the shell never derives, fetches or authorizes it.
  badge?: { state: "incomplete" | "complete" | "unknown"; label: string };
}

interface AdminShellProps {
  locale: string;
  navigation: readonly AdminNavigationItem[]; // already role-filtered
  children: React.ReactNode;
}

interface AdminTemplateProps extends SurfaceStateProps {
  title: string;
  description?: string;
  breadcrumbs?: readonly { label: string; href?: string }[];
  actions?: React.ReactNode;
  toolbar?: React.ReactNode;
}
```

Rules that follow from the agreement and are enforced by tests:

1. **Routes own everything that is not layout.** Fetching, authorization,
   validation, redirects, `notFound()`, the choice of `state`, and every server
   action stay in `src/app/[locale]/**/page.tsx`. A surface that imported
   `@/modules`, `@/infrastructure`, or `next/headers` would be a design bug —
   asserted statically in `tests/unit/surfaces/admin-contract.test.tsx`.
2. **`AdminShell` is presentation only.** It receives `navigation` already
   filtered by capability and never sees a role. The revenue-opacity rule
   (AC-03) therefore cannot be broken inside a surface: no surface declares a
   `totalInCents`/`subtotalInCents` prop at all.
3. **Density is global.** The root `<html data-density>` attribute (written by
   the locale layout from the cookie) is the only density input. No surface
   accepts a `density` prop; the compact geometry comes from the tokens that
   attribute switches (`h-control-*`, `p-card`, `h-table-row`, `h-badge`).
4. **Server Components by default.** Only `DensitySwitch`, `AdminTabNav`
   consumers that swap panels, and pre-existing client controls declare
   `"use client"`.
5. **A surface over 250 lines extracts an organism.** `AdminTemplate`,
   `AdminDataTable`, `AdminFormSection`, and the account regions are separate
   files for exactly this reason.

---

## 2. Delivered surfaces

| Surface            | File                                                  | Regions (§5.3)                                                      | States             |
| ------------------ | ----------------------------------------------------- | ------------------------------------------------------------------- | ------------------ |
| `AdminShell`       | `src/components/surfaces/admin/admin-shell.tsx`       | `sidebar`, `topbar`, `page-header`, `content`                       | — (layout)         |
| `AdminTemplate`    | `…/admin-template.tsx`                                | `page-header`, `toolbar`, `content`                                 | all five           |
| `AdminPageHeader`  | `…/admin-page-header.tsx`                             | breadcrumbs, title, description, actions                            | —                  |
| `AdminDataTable`   | `…/admin-data-table.tsx`                              | `table`, `empty`, `footer` (pagination)                             | `ready`/`empty`    |
| `AdminFilterBar`   | `…/admin-filter-bar.tsx`                              | `filters` (search + active chips + reset)                           | —                  |
| `AdminEmptyState`  | `…/admin-empty-state.tsx`                             | `empty`                                                             | `empty`            |
| `AdminFormSection` | `…/admin-form-section.tsx`                            | `sections` (title, description, actions, footer)                    | —                  |
| `AdminStatCard`    | `…/admin-stat-card.tsx`                               | dashboard KPI                                                       | tone variants      |
| `AdminStatusBadge` | `…/admin-status-badge.tsx`                            | status vocabulary over `Badge`                                      | —                  |
| `AdminTabNav`      | `…/admin-tab-nav.tsx`                                 | section switch (links \| tabs)                                      | current state      |
| `AdminStateRegion` | `…/admin-state.tsx`                                   | default `loading`/`empty`/`error`/`unauthorized`                    | all non-ready      |
| `DensitySwitch`    | `…/density-switch.tsx`                                | topbar utility, client                                              | —                  |
| `AccountSurface`   | `src/components/surfaces/account/account-surface.tsx` | `nav`, `overview`, `sessions`, `orders`, `deliverables`, `security` | all five           |
| Account regions    | `…/account-sections.tsx`                              | `sessions`, `orders`, `deliverables`, `security`                    | `empty` per region |

`AdminShell` additionally takes `brand`, `roleLabel`, `secondaryNavigation`,
`sessionControl`, `utilities`, and `skipLinkLabel` — all optional except
`brand`/`roleLabel`, all pre-rendered nodes. These are additive to the frozen
`AdminShellProps` and are what keep the shell to one chrome without giving it
data access (see §4).

---

## 3. Migrated inventory

Migrated in this pass (all `tsc --noEmit` clean, all palette-free):

- `src/app/[locale]/admin/page.tsx` (dashboard; tables extracted to
  `admin/dashboard-tables.tsx`)
- `admin/orders/page.tsx`, `admin/orders/[orderNumber]/page.tsx` (regions in
  `orders/[orderNumber]/order-detail-regions.tsx`)
- `admin/products/page.tsx`, `admin/products/[id]/edit/page.tsx`,
  `admin/products/[id]/edit/product-edit-tabs.tsx`,
  `admin/products/[id]/edit/prompts-panel.tsx`
- `admin/inventory/page.tsx`, `admin/sessions/page.tsx` (table in
  `sessions/sessions-table.tsx`), `admin/sessions/copy-link-button.tsx`
- `admin/customers/page.tsx`, `admin/customers/[id]/page.tsx`
- `admin/users/page.tsx`
- `admin/jobs/page.tsx`, `admin/deliverables/page.tsx`,
  `admin/deliverables/presigned-link-button.tsx`
- `admin/newsletter/page.tsx`, `admin/contact/page.tsx`
- `admin/llm-costs/page.tsx`
- `admin/my-orders/page.tsx`, `admin/my-sessions/page.tsx`,
  `admin/my-calendar/page.tsx`, `admin/my-profile/page.tsx`
- `admin/settings/configuration/page.tsx`, `admin/settings/legal/page.tsx`
  (form tabs in `settings/legal/legal-sections.tsx`), and the owner-only
  `admin/compliance/page.tsx`, which now also renders inside `AdminTemplate`
  (the readiness panel takes `heading={false}` so the page keeps one `h1`)
- `admin/layout.tsx` (one shell, role-filtered nav from props, density switch,
  sign-out via `logoutAction`)
- `src/app/[locale]/account/page.tsx` (265 → 194 lines; regions extracted)
- `src/components/compliance/{statutory-identity,readiness-panel,legal-action-form,document-editor}.tsx`
- `src/components/settings/settings-form.tsx`
- `src/components/account/account-popover.tsx`

### Palette count (AC-06) at Stream B merge

| Scope                                                                | Before                                                             | After                                                                                                          |
| -------------------------------------------------------------------- | ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Migrated admin pages/components + account + auth-adjacent components | 60/264 (dashboard) … per-file baseline in `DESIGN-SYSTEM-AUDIT.md` | **0** per file                                                                                                 |
| Files still carrying palette classes                                 | 26 admin TSX files                                                 | **3** — all Stream A (`admin/setup` 42, `admin/products/new` 23, `products/[id]/edit/product-details-form` 33) |

At the original Stream B merge, AC-06 could not close from Stream B alone because
those three files belonged to ISS-202. Stream A later merged in PR #138; the
combined gate now covers them and the current review records AC-06 as passing.
The counts in this section are a historical baseline; see
[`ISS-203-CLOSEOUT-REVIEW.md`](./ISS-203-CLOSEOUT-REVIEW.md) for current evidence.

---

## 4. Additive props (widening the frozen contract)

Recorded so the integration owner can fold these into the spec instead of
rediscovering them:

| Component             | Addition                                                                                    | Why it does not weaken the contract                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `AdminNavigationItem` | `testId?: string`                                                                           | Preserves pre-existing E2E selectors (`nav-legal`, `nav-compliance`, `nav-sessions`, …). Presentation metadata, not a permission. |
| `AdminShellProps`     | `brand`, `roleLabel`, `secondaryNavigation`, `sessionControl`, `utilities`, `skipLinkLabel` | Pre-rendered nodes supplied by the layout; the shell still never fetches, authorizes, or filters.                                 |
| `AdminTemplateProps`  | `"data-testid"?: string`, `className?`                                                      | Test hooks and page-level width only.                                                                                             |
| `AdminTemplateProps`  | `stateLabels?: AdminStateLabels`                                                            | Lets a route pass translated state copy without the surface calling `useTranslations`.                                            |
| `AdminTemplateProps`  | `headingLevel?: "h1" \| "h2"`                                                               | Keeps heading order legal when a template nests under another `h1`.                                                               |
| `AdminDataTable`      | `footer?: React.ReactNode`, `captionHidden?`                                                | Pagination stays route-owned; the table only positions it.                                                                        |
| `AdminFormSection`    | `tone?: "default" \| "muted"`, `actions?`, `footer?`, `headingLevel?`, `flush?`             | Section-level presentation; no data.                                                                                              |
| `AdminStatusBadge`    | `title?: string` (native tooltip), `label?`, `tone?`, `size?`                               | LLM fallback reason and status vocabularies. Text only, never HTML.                                                               |
| `AdminTabNav`         | `kind?: "navigation" \| "tabs"`                                                             | The product-edit container is a real `role="tablist"`; URL-driven tabs stay `<a aria-current>`.                                   |
| `AccountSurface`      | `slots` keyed by `AccountRegion`                                                            | §5.2 slot override, same shape as `stateContent`.                                                                                 |

`AdminTemplateProps.title`/`description` are `string` on purpose: passing JSX
gave TS2322 twice during migration, and a string keeps the header text
translatable at the call site.

---

## 5. Tests

| Test                                                 | Covers                                                                                                                                                                                                  |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/surfaces/admin-contract.test.tsx`        | fixture-props render of shell, template (all five states), data table (empty + footer), form section slots, tab nav (links + tabs), status badge, stat card, account surface (each tab + slot override) |
| `tests/unit/surfaces/palette-gate.test.ts`           | AC-06 for every file this stream owns; AC-07 (250-line ceiling); e2e selector contract (every `getByTestId` target still rendered); surface `data-testid`/`data-source` passthrough; label text         |
| `tests/unit/component-boundaries.test.ts` (existing) | atom import boundary                                                                                                                                                                                    |
| `tests/unit/i18n.test.ts` (existing)                 | parity + static key resolution for all new `Admin.*`, `Collaborator.*`, `Account.*` keys                                                                                                                |

Latest run (branch `arena/16aaee3d-com`, 2026-12-06):

```
tests/unit/surfaces/admin-contract.test.tsx   44 passed
tests/unit/surfaces/palette-gate.test.ts      15 passed
tests/unit/surfaces/admin-contract.test.tsx   49 passed
tests/unit                                   1151 passed (82 files)
npx tsc --noEmit                              clean
npx next lint --dir src --max-warnings=0      no warnings
npx next build                                succeeds (all admin + account routes compiled)
npx prettier --check (branch diff)            clean
```

**Scope delta:** 59 files (23 added, 36 modified), +6,376 / −2,760, plus the
follow-up fix commit. Stream A's five ISS-202 files are byte-identical to
`main`.

### Integration and e2e — run locally, not deferred

These were originally reported as "unrun, need Postgres". They now run here:
`docs/guides/SANDBOX-TOOLCHAINS.md` supplies a real Chromium
(`@sparticuz/chromium`) and a real PostgreSQL (`@embedded-postgres/linux-x64`)
without Docker or a CDN, and the Mailpit/S3 stubs cover the notification and
deliverable paths.

```
tests/integration                213 passed (46 files)
E2E, production build            47 passed, 1 skipped (theme-override needs THEME_PACKS)
E2E, THEME_PACKS=atelier-sample  1 passed (Gate 6b)
```

**Running Gate 6 locally is what found the four defects it was hiding.** All
four passed unit tests and typecheck; three needed a browser to observe:

1. `Button asChild` rendered from a server component crashed the response —
   the atom attached an `onClick` closure unconditionally and `asChild` clones
   a `next/link` (a client component), so React refused to serialize the
   function prop. Every admin page 500'd. 13 of the 16 E2E failures.
2. The shell rendered each `nav-*` test id twice (desktop sidebar + narrow
   rail, both in the DOM), a Playwright strict-mode violation.
3. `AdminStatGrid` dropped `data-testid`; `AdminFormSection` dropped
   `data-source` on every settings row.
4. `Label`'s required `*` was a text node, so `getByLabel(name, {exact:true})`
   returned zero matches for every required field.

Each now has a unit guard in `palette-gate.test.ts` / `button.test.tsx`,
verified by reverting the fix and watching the test fail.

**Still not a CI-parity claim.** This sandbox runs PostgreSQL 19.0 beta, CI
runs 16; the stubs are not real Mailpit/MinIO. CI remains the release gate.

```bash
npx vitest run tests/unit/surfaces
npx tsc --noEmit
npx next lint --dir src --max-warnings=0
```

---

## 6. Manifest handoff (integration owner)

> **Completed.** The branch owner of `arena/16aaee3d-com` was assigned sole
> integration ownership for this update and applied it: manifest entries,
> `AccountPopover` correction, and the regenerated catalog are in commits
> `74ddc8c` and `e625ba0`, with `catalog:check` passing. The §6 text below is
> kept as the record of what was handed over.

`src/components/ui/manifest.ts` and `docs/specs/COMPONENT-CATALOG.md` are
reserved. Submit these entries; do not edit the files from this branch:

```ts
// src/components/surfaces/admin/admin-shell.tsx
{ name: "AdminShell", layer: "surface", status: "stable",
  purpose: "Single admin chrome: sidebar, topbar, content.",
  whenToUse: "The admin layout only.",
  whenNotToUse: "Never re-declare chrome inside a page.",
  ownerSurface: ["admin"], tokens: ["surface-*", "border-*", "space-*", "z-*"] }

// …/admin-template.tsx
{ name: "AdminTemplate", layer: "surface",
  purpose: "Admin page body: page header, toolbar, state-aware content.",
  whenToUse: "Every admin page.", ownerSurface: ["admin"] }

// …/admin-data-table.tsx
{ name: "AdminDataTable", layer: "organism",
  purpose: "Stable table contract: columns, rows, empty, pagination footer.",
  whenToUse: "Every admin list.", ownerSurface: ["admin"] }

// …/admin-form-section.tsx   (AdminFormSection)
// …/admin-filter-bar.tsx     (AdminFilterBar)
// …/admin-empty-state.tsx    (AdminEmptyState)
// …/admin-stat-card.tsx      (AdminStatCard)
// …/admin-status-badge.tsx   (AdminStatusBadge)
// …/admin-tab-nav.tsx        (AdminTabNav)
// …/admin-state.tsx          (AdminStateRegion)
// …/density-switch.tsx       (DensitySwitch, layer "molecule")
// src/components/surfaces/account/account-surface.tsx  (AccountSurface, layer "surface")
// src/components/surfaces/account/account-sections.tsx (AccountSessionList, AccountOrderList,
//                                                        AccountDeliverableList, AccountSecurityPanel)
```

Each entry needs `file`, `purpose`, `whenToUse`, `whenNotToUse`, `a11y`, and
`since: "ISS-203"` filled in the manifest's own shape.

**One existing entry also needs a correction.** `AccountPopover`
(`src/components/account/account-popover.tsx`) moved from raw palette classes to
design tokens in this PR — `bg-zinc-900` → `bg-surface-inverse`,
`text-zinc-700` → `text-fg-muted`, `border-zinc-200` → `border-border-subtle`,
`rounded-full` → `rounded-pill`, `h-8 w-8` → `h-avatar-sm w-avatar-sm` — and its
signed-out branch now renders `Button` instead of a hand-styled `<Link>`. Its
manifest entry still declares `tokens: []`. Suggested replacement:

```ts
{ name: "AccountPopover", layer: "molecule",
  file: "src/components/account/account-popover.tsx",
  // …purpose/whenToUse/whenNotToUse unchanged…
  tokens: ["surface-inverse", "fg-inverse", "fg-muted", "fg-default",
           "surface-card", "surface-hover", "border-subtle", "rounded-pill",
           "avatar-sm", "duration-fast"] }
```

This is exactly the handoff this section exists for: the change is described and
tested here, and the reserved files are updated once, by the integration owner,
rather than from two branches at the same time.

---

## 7. Initial Stream B acceptance snapshot (2026-12-06)

This table records the first Stream B handoff, before ISS-202 and the combined
closeout review. Its AC-02/AC-06 statuses are historical; the current matrix is
in [`ISS-203-CLOSEOUT-REVIEW.md`](./ISS-203-CLOSEOUT-REVIEW.md).

| AC                                                                 | Status                      | Evidence / blocker                                                                                                                                                |
| ------------------------------------------------------------------ | --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| AC-01 one admin shell, role-aware nav from props                   | **done**                    | `admin/layout.tsx` builds the filtered arrays; `AdminShell` has no role prop.                                                                                     |
| AC-02 empty/loading/error, pagination, stable table contract       | **done for migrated lists** | `AdminDataTable` + `AdminStateRegion` + `footer`; pagination control is route-supplied where a list paginates.                                                    |
| AC-03 collaborators never receive `totalInCents`/`subtotalInCents` | **done by construction**    | No surface declares a money prop; `Money` receives formatted rows inside route-built markup. Needs Stream A's integrated review to confirm combined coverage.     |
| AC-04 density switch (`data-density="compact"`)                    | **done**                    | `DensitySwitch` in the admin topbar writes the root attribute; tokens switch geometry.                                                                            |
| AC-05 contract tests with fixture props + slot overrides           | **done**                    | `tests/unit/surfaces/admin-contract.test.tsx`.                                                                                                                    |
| AC-06 zero palette classes in admin/account/auth                   | **partial**                 | 0 in executable code across every Stream B file; 5 Stream A files remain (see §9).                                                                                |
| AC-07 no admin page > 250 lines without extraction                 | **done**                    | Every owned `page.tsx` is ≤ 250 lines (largest: order detail 240, dashboard 220, contact 218, jobs 217, account 207). `palette-gate.test.ts` asserts the ceiling. |

**Historical dependency note:** At this handoff, AC-06 was waiting on Stream A
(ISS-202) and the five files listed in §9. Stream A later merged in PR #138;
the combined gate now covers those files. See the current closeout review for
AC-06 evidence and the remaining AC-02 blocker. `AuthTemplate` is used from its
frozen contract (ISS-204) and is not edited in this Stream B diff.

---

## 8. Handoff to the integration owner

### 8.1 Palette count (AC-06 evidence, measured on `b5f63cd`)

Executable-code hits only; the gate in `palette-gate.test.ts` strips comments
first (the surfaces name old classes in their doc comments to explain what they
replaced).

| Scope                                                                                    | Before                                                   | After                 |
| ---------------------------------------------------------------------------------------- | -------------------------------------------------------- | --------------------- |
| Stream B admin pages, account page, surfaces, compliance, settings form, account popover | 60/264 (dashboard) down to 5 (presigned button) per file | **0**                 |
| Stream A (ISS-202) — untouched, still counts toward combined AC-06                       | —                                                        | **86** across 5 files |

### 8.2 Files renamed/extracted on this branch

Four files were added next to the pages they serve, so an import path may have
moved for a reviewer diffing against `main`:

- `admin/dashboard-tables.tsx` — dashboard inventory + recent-orders tables
- `admin/sessions/sessions-table.tsx` — sessions table (also exports `SESSION_STATUSES`)
- `admin/orders/[orderNumber]/order-detail-regions.tsx` — addresses, payments, bookings, line items, totals
- `admin/settings/legal/legal-sections.tsx` — identity, jurisdiction, documents tabs
- `src/components/surfaces/account/account-{surface,sections,surface-contract}.tsx`

Nothing was deleted; every extraction is a move of markup that the page still
composes.

### 8.3 Behaviour changes a reviewer should know about

1. `ReadinessPanel` gained `heading?: boolean` (default `true`). The compliance
   page passes `heading={false}` so the page keeps a single `h1` now that it
   renders inside `AdminTemplate`.
2. `AdminFormSection` gained `tone?: "default" | "muted"`.
3. `AdminTabNav` gained `kind?: "navigation" | "tabs"`; the product-edit
   container is now a real `role="tablist"`.
4. `AdminStatusBadge` gained `title?: string` for the LLM fallback reason.
5. Admin sign-out is now wired to `logoutAction` in the shell's session control
   (it was previously unwired).
6. `AdminTemplate` now wraps its header in `data-region="page-header"` and
   `AdminFormSection` carries `data-region="sections"`, so region assertions do
   not depend on a child atom's internals.

Four atom-level fixes came out of running Gate 6 locally. They change shared
components, so they are worth a careful look even though they are small:

7. `Button` attaches `onClick` only when it has a handler or a loading state to
   guard. It previously attached a wrapper unconditionally, which made
   `<Button asChild>` unrenderable from any server component: `asChild` clones
   a `next/link` (client), and React will not serialize a function prop. This
   is a pre-existing atom bug that no code hit until Stream B.
8. The shell's narrow-screen nav rail qualifies its ids with `-rail`
   (`nav-legal-rail`). The desktop sidebar keeps the bare `nav-legal`. Both
   copies are always in the DOM, so sharing an id made the locator ambiguous.
9. `AdminStatGrid` forwards rest props (it was dropping `data-testid`), and
   `AdminFormSection` forwards `data-*` (it was dropping `data-source`).
10. `Label`'s required marker is CSS `::before` content, not a text node. Same
    pixels, but the label's text is now exactly its text rather than
    `"Title *"`, so exact-label queries and the accessible name agree.
11. The setup reminder is back (ISS-216), as data rather than a hard-coded
    attribute: `AdminNavigationItem.badge` is optional and presentation-only, and
    the admin layout passes the state it already read. Three states, because "no
    badge" and "the read failed" are different answers — `incomplete` warns,
    `complete` reports done, `unknown` says the status is unavailable. The
    previous `.catch(() => false)` folded a failed read into "not incomplete",
    which renders as reassurance at the moment the check could not run.

### 8.4 Test additions

- `tests/unit/surfaces/admin-contract.test.tsx` — 56 tests, fixture props only.
- `tests/unit/surfaces/setup-nav-badge.test.ts` — 5 tests covering the three
  setup-read outcomes (incomplete / complete / failed) on the pure mapping.
- `tests/e2e/admin-setup-reminder.spec.ts` — 4 tests: the owner sees a labelled
  badge, a non-owner never sees the entry, the link still navigates, and the
  badge never claims completion while setup is unfinished.
- `tests/unit/surfaces/palette-gate.test.ts` — 15 tests: AC-06 palette, hex,
  `dark:`, AC-07 ceiling, surface import boundary, no density prop, one
  `"use client"`, route-owns-authorization, the e2e selector contract, surface
  `data-testid`/`data-source` rendering, and the label text. The last three
  exist because the defects they now cover were only visible in a browser;
  each was verified by reverting its fix and watching the test fail.
- `tests/unit/components/button.test.tsx` — 2 added: `asChild` without
  `onClick` injects no function prop, `asChild` with one still guards it.

### 8.5 Not done here (by design)

- `src/components/ui/manifest.ts` and `docs/specs/COMPONENT-CATALOG.md` are
  reserved — §6 holds the entries to paste.
- `AuthTemplate` (ISS-204) is used from its frozen contract, not edited.
- No route handler, server action, authz rule, or service boundary changed.

---

## 9. Stream A remainder — historical at handoff, resolved by PR #138

The table preserves the five ISS-202 files excluded from the original Stream B
diff and their palette counts at that time. Stream A later migrated them in PR
#138; the current combined gate and AC-06 evidence are linked in the
[closeout review](./ISS-203-CLOSEOUT-REVIEW.md).

| File                                                                 | Hits   |
| -------------------------------------------------------------------- | ------ |
| `src/app/[locale]/admin/setup/page.tsx`                              | 30     |
| `src/app/[locale]/admin/products/new/page.tsx`                       | 21     |
| `src/app/[locale]/login/page.tsx`                                    | 13     |
| `src/app/[locale]/admin/products/[id]/edit/product-details-form.tsx` | 12     |
| `src/app/[locale]/register/page.tsx`                                 | 10     |
| **Total**                                                            | **86** |

Resolved in PR #138: the five paths are included in the combined
`tests/unit/surfaces/palette-gate.test.ts` scan, so AC-06 is enforced across
admin/account/auth. See the closeout review for current passing evidence.

---

## 10. Missing token mappings (for review, not fixed here)

- Account and admin "muted panel" backgrounds use `bg-surface-muted`; there is
  no distinct `surface-inset` token, so a shaded sub-panel and a disabled field
  share a colour.
- The legal editor's draft preview uses `status-warning-*`; a dedicated
  `surface-review` token would read better than borrowing a status colour.
- `max-w-content` maps to `container-default`; the legal identity and
  configuration screens previously used `max-w-3xl`/`max-w-4xl`. Both now use
  `max-w-content` — worth confirming `container-default` is the intended
  reading width.

---

## 11. Current combined closeout (2026-12-08)

The original Stream B acceptance table in §7 and Stream A blocker in §9 are
historical snapshots. The current combined review is
[`ISS-203-CLOSEOUT-REVIEW.md`](./ISS-203-CLOSEOUT-REVIEW.md): AC-01 and AC-03–
AC-07 pass; AC-02 remains incomplete because admin-list pagination and
list-specific loading/error behavior are not integrated across routes. The
GitHub issue stays open until AC-02 has route-level evidence.
