import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { Separator } from "@/components/ui/separator";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { AdminStatusBadge, type AdminStatusTone } from "./admin-status-badge";
import {
  type AdminNavigationBadgeState,
  type AdminNavigationItem,
  type AdminShellProps,
} from "./admin-surface-contract";

/**
 * AdminShell — the single admin chrome for ISS-203.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.6 (`AdminShell`: `sidebar`, `topbar`,
 * `page-header`, `content`; role-aware nav via props, never DB) and
 * `ADMIN_SPEC.md` (access control stays server-side).
 *
 * Region order is fixed: `sidebar` → `topbar` → `page-header` (rendered by the
 * page's `AdminTemplate`) → `content`.
 *
 * Boundaries this component enforces:
 * - **No data access.** It does not import `@/modules/*`, `next/headers`, the
 *   DB, or any service. The layout passes capability-filtered navigation and a
 *   role *label*; the shell never sees a role and cannot decide access.
 * - **No revenue.** Nothing here reads money; collaborator revenue opacity is a
 *   route/query concern (`ADMIN_SPEC.md`, DASH-P23-AC-04).
 * - **Density is global.** There is no `density` prop: the rail is a layout
 *   choice at one shared breakpoint, and every dimension here consumes a
 *   geometry token (`h-control-sm`, `space-card`, `space-page-x`), so a compact
 *   view changes tokens, not markup.
 * - **Server by default.** The only interactive elements are native links and a
 *   caller-supplied sign-out form.
 */
export const ADMIN_SHELL_IDS = {
  sidebar: "admin-sidebar",
  topbar: "admin-topbar",
  content: "admin-content",
  skipLink: "admin-skip-link",
} as const;

/** Single source for the rail breakpoint, exported for layout tests. */
export const ADMIN_SHELL_RAIL_BREAKPOINT = "lg" as const;

function navLinkClass(current: boolean | undefined): string {
  return cn(
    "flex h-control-sm items-center gap-inline rounded-control border-control px-control-x text-sm font-medium",
    "transition-colors duration-fast ease-standard",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset",
    current
      ? "border-border-interactive bg-surface-selected text-fg-default"
      : "border-transparent text-fg-nav hover:bg-surface-hover hover:text-fg-default",
  );
}

/**
 * Nav badge tone per status. `complete` renders no badge at all, so it has no
 * entry here; `unknown` is a warning rather than a neutral grey because "the
 * check failed" needs attention exactly like "unfinished" does.
 */
const NAV_BADGE_TONE: Record<AdminNavigationBadgeState, AdminStatusTone> = {
  incomplete: "warning",
  complete: "success",
  unknown: "neutral",
};

/** Sidebar keeps the bare id; the rail gets its own so the two never collide. */
function qualifyTestId(testId: string, surface: "sidebar" | "rail"): string {
  return surface === "sidebar" ? testId : `${testId}-rail`;
}

function NavigationList({
  items,
  label,
  orientation,
  testId,
  surface,
}: {
  items: readonly AdminNavigationItem[];
  label: string;
  orientation: "vertical" | "horizontal";
  testId?: string;
  /**
   * Which copy of the nav this is. The shell renders each navigation twice — the
   * desktop sidebar and the narrow-screen rail — and exactly one is visible at a
   * time, but *both are in the DOM*, so they must not share a test id:
   * `getByTestId("nav-legal")` would be a Playwright strict-mode violation
   * ("resolved to 2 elements") even though one copy is `display:none`.
   *
   * The sidebar keeps the canonical `data-testid="nav-<x>"` that every e2e
   * suite uses (the suite runs at the desktop viewport). The rail appends
   * `-rail`, so mobile navigation keeps a locator of its own.
   */
  surface: "sidebar" | "rail";
}) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={label} data-slot="admin-nav" data-orientation={orientation}>
      <ul
        className={cn("flex gap-1", orientation === "vertical" ? "flex-col" : "flex-row flex-wrap")}
        data-testid={testId}
      >
        {items.map((item) => (
          <li key={`${item.href}-${item.label}`} className="min-w-0">
            <Link
              href={item.href}
              data-testid={item.testId ? qualifyTestId(item.testId, surface) : undefined}
              data-nav-surface={surface}
              data-slot="admin-nav-link"
              data-current={item.current ? "true" : undefined}
              // ISS-216 keeps the original machine-readable marker on the link
              // itself (ISS-131/SETUP-AC-01) so existing assertions and any
              // operator tooling that reads the attribute keep working.
              data-incomplete={item.badge?.state === "incomplete" ? "true" : undefined}
              aria-current={item.current ? "page" : undefined}
              className={cn(
                navLinkClass(item.current),
                orientation === "horizontal" && "whitespace-nowrap",
              )}
            >
              {item.icon ? (
                <span
                  aria-hidden="true"
                  className="inline-flex h-icon-sm w-icon-sm shrink-0 items-center"
                >
                  {item.icon}
                </span>
              ) : null}
              <span className="truncate">{item.label}</span>
              {/* Route-supplied status. The shell renders it verbatim and never
                  computes it; see `AdminNavigationItem.status`. */}
              {item.badge ? (
                <span
                  data-slot="admin-nav-badge"
                  data-state={item.badge.state}
                  className="ml-auto shrink-0 pl-2"
                >
                  <AdminStatusBadge
                    status={item.badge.state}
                    tone={NAV_BADGE_TONE[item.badge.state]}
                    label={item.badge.label}
                    size="sm"
                  />
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function AdminShell({
  locale,
  navigation,
  secondaryNavigation = [],
  brand,
  roleLabel,
  children,
  sessionControl,
  utilities,
  skipLinkLabel,
}: AdminShellProps) {
  return (
    <div data-surface="admin-shell" className="min-h-screen bg-surface-page text-fg-default">
      {skipLinkLabel ? (
        <Link
          id={ADMIN_SHELL_IDS.skipLink}
          href={`#${ADMIN_SHELL_IDS.content}`}
          className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-sticky focus:rounded-control focus:border-control focus:border-border-default focus:bg-surface-elevated focus:px-control-x focus:py-1 focus:text-sm"
        >
          {skipLinkLabel}
        </Link>
      ) : null}

      <div className="mx-auto flex w-full max-w-wide flex-col lg:flex-row lg:items-start lg:gap-8 lg:px-6 lg:py-6">
        {/*
          Sidebar region. It collapses into the horizontal rail inside the
          topbar below the shared breakpoint, so the page always has exactly one
          chrome and navigation is never lost on a narrow screen.
        */}
        <aside
          id={ADMIN_SHELL_IDS.sidebar}
          data-region="sidebar"
          data-slot="admin-sidebar"
          className="hidden shrink-0 lg:sticky lg:top-6 lg:block lg:w-56"
        >
          <div className="flex flex-col gap-1">
            <div className="flex flex-col items-start gap-1">
              <Link
                href={`/${locale}/admin`}
                className="font-heading text-lg font-semibold tracking-heading text-fg-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2"
              >
                {brand}
              </Link>
              <div data-slot="admin-role-label">{roleLabel}</div>
            </div>
            <Separator className="my-2" />
            <NavigationList
              items={navigation}
              label={brand}
              orientation="vertical"
              testId="admin-nav-primary"
              surface="sidebar"
            />
            {secondaryNavigation.length > 0 ? (
              <>
                <Separator className="my-2" />
                <NavigationList
                  items={secondaryNavigation}
                  label={brand}
                  orientation="vertical"
                  testId="admin-nav-secondary"
                  surface="sidebar"
                />
              </>
            ) : null}
            {sessionControl ? (
              <>
                <Separator className="my-2" />
                <div data-slot="admin-session-control">{sessionControl}</div>
              </>
            ) : null}
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          {/*
            Topbar region: brand + role visibility, route-supplied utilities
            (density switch and future tools), the sign-out control, and the
            horizontal rail below the breakpoint. Sticky so a long list keeps
            its context.
          */}
          <header
            id={ADMIN_SHELL_IDS.topbar}
            data-region="topbar"
            className="sticky top-0 z-sticky border-b-control border-border-subtle bg-surface-elevated px-page-x py-2 lg:static lg:rounded-card lg:border-control lg:px-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-inline">
              <div className="flex items-center gap-inline lg:hidden">
                <Link
                  href={`/${locale}/admin`}
                  className="font-heading text-sm font-semibold text-fg-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {brand}
                </Link>
                <div data-slot="admin-role-label-compact">{roleLabel}</div>
              </div>
              {/* Names the topbar on wide screens without repeating the brand
                  link a narrow screen already shows visibly. */}
              <div className="hidden lg:block">
                <VisuallyHidden>{brand}</VisuallyHidden>
              </div>
              <div className="flex items-center gap-inline">
                {utilities ? <div data-slot="admin-utilities">{utilities}</div> : null}
                {sessionControl ? (
                  <div data-slot="admin-session-control-inline" className="lg:hidden">
                    {sessionControl}
                  </div>
                ) : null}
              </div>
            </div>
            {/*
              Below the breakpoint only. The sidebar (`lg:block`) is the single
              rendered copy above it, so `nav-*` test ids exist exactly once at
              any viewport — a duplicate would make `getByTestId("nav-legal")`
              a Playwright strict-mode violation even though one copy is
              CSS-hidden. Above the breakpoint this whole rail is `display:none`
              (both `lg:hidden` and the sidebar-detection variant, so it stays
              hidden even when the sidebar is collapsed by the user), so it must
              not also render the links.
            */}
            <div
              data-slot="admin-nav-rail"
              className="mt-2 lg:hidden [@media(min-width:64rem)]:hidden supports-[height:100dvh]:lg:hidden"
            >
              <NavigationList
                items={navigation}
                label={brand}
                orientation="horizontal"
                testId="admin-nav-primary-compact"
                surface="rail"
              />
              {secondaryNavigation.length > 0 ? (
                <div className="mt-1">
                  <NavigationList
                    items={secondaryNavigation}
                    label={brand}
                    orientation="horizontal"
                    testId="admin-nav-secondary-compact"
                    surface="rail"
                  />
                </div>
              ) : null}
            </div>
          </header>

          {/*
            Content region. `AdminTemplate` renders the page-header here.
            Deliberately a `<div>`, not a `<main>`: the locale layout already
            renders the document's `<main>` around `children`, so a second one
            nested inside it gives the page two landmarks and makes
            `getByRole("main")` ambiguous. The route region is identified by
            `data-region="content"` and `ADMIN_SHELL_IDS.content` instead.
          */}
          <div
            id={ADMIN_SHELL_IDS.content}
            data-region="content"
            className="flex-1 px-page-x py-page-y lg:px-0 lg:py-0"
          >
            {children}
          </div>
        </div>
      </div>
    </div>
  );
}
