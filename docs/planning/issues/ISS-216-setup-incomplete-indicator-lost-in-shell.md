# ISS-216 — the admin shell no longer shows the incomplete-setup reminder

> **Historical scratch (resolved; no separate GitHub issue; ADR-037).** The fix
> shipped in PR #134. This file is kept for reference only; do not treat it as
> current status or an instruction set.

- **Issue**: ISS-216
- **Status**: Resolved — fixed on PR #134 before merge (see _Resolution_ below)
- **Epic**: `EPIC-011` (surface migration) / ISS-203 Stream B follow-up
- **Priority**: P2 — `ui`, `accessibility`
- **Subsystem**: `src/components/surfaces/admin/admin-shell.tsx`, `src/app/[locale]/admin/layout.tsx`, `src/app/[locale]/admin/setup/page.tsx`
- **Source**: found 2026-12-07 by review of PR #134 (ISS-203 Stream B), and flagged independently by CodeRabbit on the same PR
- **GitHub**: not filed separately — fixed on PR #134 before merge (see _Resolution_ below)

## Problem

Before the surface migration, the admin layout rendered the setup nav link with a
visible "needs attention" marker when setup was unfinished:

```tsx
// main: src/app/[locale]/admin/layout.tsx
<Link
  href={`/${locale}/admin/setup`}
  data-testid="nav-setup"
  data-incomplete={setupIncomplete} // ← the machine-readable marker
  className={setupIncomplete ? "text-amber-700 font-bold" : "text-zinc-700"}
>
  {tAdmin("setup")}
  {setupIncomplete && <span aria-hidden> •</span>} // ← the visible marker
</Link>
```

PR #134 moved the nav into `AdminShell` and dropped both the marker and the
`data-incomplete` attribute. The link still renders and is still owner-only, and
the setup wizard still reports status once you open it — but nothing tells an
owner from the dashboard that setup is unfinished.

This is a genuine regression, not a stylistic one: the whole point of the
indicator is that it is visible _before_ you go looking, and ISS-131 specified it.

## Why it was not fixed inside PR #134

Both available fixes cross a boundary that PR set for itself:

1. Add `setupIncomplete?: boolean` (or a `badge` slot) to `AdminShell`. That
   changes the frozen surface contract mid-stream, which the contract doc §1
   explicitly freezes for the duration of Stream B.
2. Read the setup state inside `AdminShell`. Forbidden by contract rule 5 — a
   surface never fetches, and it must not import `modules`, `infrastructure`, or
   `app` code.

The correct shape is (1): the layout already computes the state, so it passes
presentation data down and the shell renders it. That is a contract change, so it
belongs in a follow-up with its own review, not in a review-fix commit.

## Acceptance criteria

- `AdminShell` accepts the setup state as presentation data (prop or nav-item
  field) and renders a marker on the setup link without fetching or authorizing.
- `data-incomplete="true"` is present on `nav-setup` exactly when setup is
  unfinished, so a test can assert the state without reading classes.
- The marker is not colour-only: it carries a text or `aria-label` signal, and
  the existing owner-only restriction is unchanged.
- A unit test in `tests/unit/surfaces/admin-contract.test.tsx` covers both states.
- `docs/planning/ISS-203-STREAM-B-CONTRACT.md` §8.3 gains the contract change.

## Resolution (PR #134)

Shipped as _option 1_, the presentation-only shape this issue recommended:

- `AdminNavigationItem` gained an optional `badge`
  (`{ state: "incomplete" | "complete" | "unknown"; label: string }`). Nothing in
  the shell derives it; the field is data the route supplies.
- The admin layout computes the state once (`readSetupState`) and maps it through
  `setupNavigationBadge`, a pure function. The shell still imports no module,
  infrastructure, or app code, and makes no authorization decision — the
  `legal:manage` gate on `nav-setup` is untouched.
- A failed read is now its own state. The previous
  `.catch(() => false)` collapsed a failure into "not incomplete", which renders
  as "nothing to do" precisely when the check could not run. It now reports
  `unknown` and says so.
- The marker is never colour-only: the badge is labelled (`Finish setup`,
  `Status unavailable`, `Complete`), translated in both locales.
- `data-incomplete="true"` is back on `nav-setup`, projected from the badge, so
  the original SETUP-AC-01 assertion keeps working.

Coverage: 5 unit tests on the pure mapping (incomplete / complete / failed),
6 rendering tests in `admin-contract.test.tsx`, and 5 e2e tests in
`admin-setup-reminder.spec.ts`. Removing the badge fails 2 of the e2e tests;
mapping a failed read to `complete` fails the unit test.

## References

- PR #134 — where the regression was introduced and identified
- `docs/planning/ISS-203-STREAM-B-CONTRACT.md` §1 (frozen contract), §5.2 rule 5
