import * as React from "react";

/**
 * Shared admin surface contract (ISS-203).
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §5.2 (`SurfaceContract`), §5.6
 * (admin surfaces) and `docs/specs/ADMIN_SPEC.md` ("Surfaces").
 *
 * Frozen agreements this file encodes (all five admin surfaces import it):
 *
 * - `state` is owned by the **route**. A page decides `ready` / `empty` /
 *   `error`; a surface only renders the state it is handed. No admin surface
 *   fetches, authorizes, or inspects a query result.
 * - `children` is always the route-provided content. A surface never replaces a
 *   region a route did not ask it to replace.
 * - `compact` is *not* a prop. Density is the root
 *   `<html data-density="comfortable|compact">` attribute set by the locale
 *   layout, and the admin chrome differs in layout only (a sidebar that needs a
 *   wider column below `lg`). Component geometry (row height, control height,
 *   card padding) follows the tokens that attribute switches.
 * - `slots` are `React.ReactNode` values, so a route may pass server-rendered
 *   region overrides (or plain markup) without the surface knowing what they
 *   contain. A slot replaces one declared region; it never reorders the page.
 * - No props carry `totalInCents`/`subtotalInCents` by construction: the
 *   surfaces are layout, and revenue opacity stays in the route/service layer
 *   (`ADMIN_SPEC.md` access control table).
 */

/** §5.2 state union. The route decides which value applies. */
export type SurfaceState = "ready" | "loading" | "empty" | "error" | "unauthorized";

/**
 * Props every admin surface accepts.
 *
 * `stateContent` lets a route replace the *default* rendering of a non-ready
 * state without rebuilding the surface (for example an operation-specific
 * error message). A missing entry falls back to the surface's default, which is
 * always a complete region — never `null` (§5.5 rule 6).
 */
export interface SurfaceStateProps {
  state?: SurfaceState;
  children: React.ReactNode;
  stateContent?: Partial<Record<SurfaceState, React.ReactNode>>;
}

export interface AdminBreadcrumb {
  label: string;
  /** Absent on the trailing crumb, which is the current page. */
  href?: string;
}

/** Sidebar link. The layout builds these already filtered by capability. */
export interface AdminNavigationItem {
  href: string;
  label: string;
  current?: boolean;
  icon?: React.ReactNode;
  /**
   * Additive, optional: keeps an existing `data-testid` on the rendered link so
   * the E2E selectors that predate ISS-203 (`nav-legal`, `nav-compliance`, …)
   * keep passing. It is presentation metadata, not a permission.
   */
  testId?: string;
  /**
   * Optional, additive: an at-a-glance status for this nav entry, rendered as a
   * badge. The layout passes a value it already computed; the shell renders it
   * and never derives, fetches, or authorizes it (contract rule 5).
   *
   * Three states, because "unfinished" and "we could not tell" are different
   * answers and neither may masquerade as the other:
   * - `incomplete` — attention needed (ISS-131's "dot until complete"), and the
   *                  only state that sets `data-incomplete="true"` on the link
   * - `complete`   — finished
   * - `unknown`    — the read failed; the operator is told rather than shown a
   *                  reassuring "nothing to do"
   *
   * `label` is required on purpose: a dot alone is not an accessible signal, so
   * the badge carries both a machine-readable `data-state` and visible text.
   */
  badge?: AdminNavigationBadge;
}

/**
 * A labelled sidebar group (ISS-215). The layout builds and filters the items;
 * the shell renders the group label, optional icon, and a collapsible body.
 */
export interface AdminNavigationGroup {
  /** Stable id used for `data-testid="nav-group-<id>"` and tests. */
  id: string;
  /** Translated group label, e.g. "Catalog". */
  label: string;
  /** Optional inline icon; decorative and `aria-hidden` in the shell. */
  icon?: React.ReactNode;
  /** Capability-filtered items; may be empty (the group is then not rendered). */
  items: readonly AdminNavigationItem[];
  /** Render the group as a native `<details>` section. */
  collapsible?: boolean;
  /** Open a collapsible group by default. */
  defaultOpen?: boolean;
}

export type AdminNavigationBadgeState = "incomplete" | "complete" | "unknown";

export interface AdminNavigationBadge {
  state: AdminNavigationBadgeState;
  /** Short visible text, e.g. "Finish setup" or "Status unavailable". */
  label: string;
}

export interface AdminShellProps {
  locale: string;
  /**
   * Role-filtered flat navigation. Kept for callers/tests that do not need
   * groups; the admin layout uses `navigationGroups` instead.
   */
  navigation?: readonly AdminNavigationItem[];
  /** Labelled groups, already filtered by capability (ISS-215). */
  navigationGroups?: readonly AdminNavigationGroup[];
  /** Secondary, utility-level links (settings, setup). Optional. */
  secondaryNavigation?: readonly AdminNavigationItem[];
  /** Optional label above the secondary group, e.g. "Owner". */
  secondaryNavigationLabel?: string;
  /** Optional decorative icon next to the secondary label. */
  secondaryNavigationIcon?: React.ReactNode;
  brand: string;
  /** Pre-rendered role chip (the layout uses `AdminStatusBadge`). */
  roleLabel: React.ReactNode;
  children: React.ReactNode;
  /** Sign-out form; the layout supplies the action, the shell only positions it. */
  sessionControl?: React.ReactNode;
  /** Rendered in the topbar; used by the density switch and future tools. */
  utilities?: React.ReactNode;
  skipLinkLabel?: string;
}

export interface AdminTemplateProps extends SurfaceStateProps {
  className?: string;
  title: string;
  description?: string;
  breadcrumbs?: readonly AdminBreadcrumb[];
  actions?: React.ReactNode;
  toolbar?: React.ReactNode;
  /**
   * Labels for the built-in non-ready regions. Routes pass translated strings;
   * the surface never calls `useTranslations` (§2 rule 3 / §4.8).
   */
  stateLabels?: AdminStateLabels;
  /** `h1` by default; a nested use may pass `h2` to keep heading order. */
  headingLevel?: "h1" | "h2";
}

export interface AdminStateLabels {
  loading?: string;
  empty?: string;
  error?: string;
  unauthorized?: string;
}

/**
 * The rail/topbar breakpoint shared by `AdminShell` so the nav and the content
 * column never disagree about when the sidebar collapses.
 */
export const ADMIN_RAIL_BREAKPOINT = "lg" as const;
