import * as React from "react";
import Link from "next/link";
import { Separator } from "@/components/ui/separator";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { NavigationGroups, NavigationList } from "./admin-nav";
import { type AdminShellProps } from "./admin-surface-contract";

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

export function AdminShell({
  locale,
  navigation = [],
  navigationGroups,
  secondaryNavigation = [],
  secondaryNavigationLabel,
  secondaryNavigationIcon,
  brand,
  roleLabel,
  children,
  sessionControl,
  utilities,
  skipLinkLabel,
}: AdminShellProps) {
  const hasGroups = Boolean(
    navigationGroups && navigationGroups.some((group) => group.items.length > 0),
  );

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
            {hasGroups ? (
              <NavigationGroups
                groups={navigationGroups!}
                label={brand}
                orientation="vertical"
                testId="admin-nav-primary"
                surface="sidebar"
              />
            ) : (
              <NavigationList
                items={navigation}
                label={brand}
                orientation="vertical"
                testId="admin-nav-primary"
                surface="sidebar"
              />
            )}
            {secondaryNavigation.length > 0 ? (
              <>
                <Separator className="my-2" />
                {secondaryNavigationLabel ? (
                  <span
                    data-slot="admin-nav-group-label"
                    className="flex items-center gap-inline px-control-x py-1 text-2xs font-semibold uppercase tracking-wide text-fg-muted"
                  >
                    {secondaryNavigationIcon ? (
                      <span
                        aria-hidden="true"
                        className="inline-flex h-icon-sm w-icon-sm shrink-0 items-center"
                      >
                        {secondaryNavigationIcon}
                      </span>
                    ) : null}
                    <span>{secondaryNavigationLabel}</span>
                  </span>
                ) : null}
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
              {hasGroups ? (
                <NavigationGroups
                  groups={navigationGroups!}
                  label={brand}
                  orientation="horizontal"
                  testId="admin-nav-primary-compact"
                  surface="rail"
                />
              ) : (
                <NavigationList
                  items={navigation}
                  label={brand}
                  orientation="horizontal"
                  testId="admin-nav-primary-compact"
                  surface="rail"
                />
              )}
              {secondaryNavigation.length > 0 ? (
                <div className="mt-1">
                  {secondaryNavigationLabel ? (
                    <span
                      data-slot="admin-nav-group-label"
                      className="flex items-center gap-inline px-control-x py-1 text-2xs font-semibold uppercase tracking-wide text-fg-muted"
                    >
                      {secondaryNavigationIcon ? (
                        <span
                          aria-hidden="true"
                          className="inline-flex h-icon-sm w-icon-sm shrink-0 items-center"
                        >
                          {secondaryNavigationIcon}
                        </span>
                      ) : null}
                      <span>{secondaryNavigationLabel}</span>
                    </span>
                  ) : null}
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
