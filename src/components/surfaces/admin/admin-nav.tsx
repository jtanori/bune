"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { AdminStatusBadge, type AdminStatusTone } from "./admin-status-badge";
import { selectCurrentNavHref } from "./admin-nav-active";
import {
  type AdminNavigationBadgeState,
  type AdminNavigationGroup,
  type AdminNavigationItem,
} from "./admin-surface-contract";

/**
 * Client navigation list for the admin shell (ISS-215).
 *
 * Only this list is a client component: `AdminShell` and the layout stay
 * server-rendered, and the layout still owns role/capability filtering. The
 * client reads `usePathname()` so `aria-current` follows client-side
 * navigation, which a server-only header cannot do.
 */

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

const NAV_BADGE_TONE: Record<AdminNavigationBadgeState, AdminStatusTone> = {
  incomplete: "warning",
  complete: "success",
  unknown: "neutral",
};

function qualifyTestId(testId: string, surface: "sidebar" | "rail"): string {
  return surface === "sidebar" ? testId : `${testId}-rail`;
}

function withCurrent(
  items: readonly AdminNavigationItem[],
  currentHref: string | undefined,
): AdminNavigationItem[] {
  if (!currentHref) return [...items];
  return items.map((item) => ({
    ...item,
    current: Boolean(item.current || item.href === currentHref),
  }));
}

function NavigationItems({
  items,
  orientation,
  surface,
}: {
  items: readonly AdminNavigationItem[];
  orientation: "vertical" | "horizontal";
  surface: "sidebar" | "rail";
}) {
  if (items.length === 0) return null;
  return (
    <ul
      className={cn("flex gap-1", orientation === "vertical" ? "flex-col" : "flex-row flex-wrap")}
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
  );
}

export interface FlatNavigationProps {
  items: readonly AdminNavigationItem[];
  label: string;
  orientation: "vertical" | "horizontal";
  testId?: string;
  surface: "sidebar" | "rail";
  pathname: string;
}

/** Pure flat navigation renderer; the client wrapper supplies the pathname. */
export function FlatNavigation({
  items,
  label,
  orientation,
  testId,
  surface,
  pathname,
}: FlatNavigationProps) {
  const currentHref = selectCurrentNavHref(
    pathname,
    items.map((item) => item.href),
  );
  const marked = withCurrent(items, currentHref);
  if (marked.length === 0) return null;
  return (
    <nav aria-label={label} data-slot="admin-nav" data-orientation={orientation}>
      <NavigationItems items={marked} orientation={orientation} surface={surface} />
    </nav>
  );
}

export interface GroupedNavigationProps {
  groups: readonly AdminNavigationGroup[];
  label: string;
  orientation: "vertical" | "horizontal";
  testId?: string;
  surface: "sidebar" | "rail";
  pathname: string;
}

/** Pure grouped renderer; the client wrapper supplies the pathname. */
export function GroupedNavigation({
  groups,
  label,
  orientation,
  testId,
  surface,
  pathname,
}: GroupedNavigationProps) {
  const visible = groups.filter((group) => group.items.length > 0);
  if (visible.length === 0) return null;

  const currentHref = selectCurrentNavHref(
    pathname,
    visible.flatMap((group) => group.items.map((item) => item.href)),
  );

  return (
    <nav
      aria-label={label}
      data-slot="admin-nav"
      data-orientation={orientation}
      data-testid={testId}
    >
      {visible.map((group) => {
        const items = withCurrent(group.items, currentHref);
        const open = Boolean(group.defaultOpen || items.some((item) => item.current));
        const groupTestId = `nav-group-${group.id}${surface === "rail" ? "-rail" : ""}`;
        const groupLabel = (
          <span
            data-slot="admin-nav-group-label"
            className="flex items-center gap-inline px-control-x py-1 text-2xs font-semibold uppercase tracking-wide text-fg-muted"
          >
            {group.icon ? (
              <span
                aria-hidden="true"
                className="inline-flex h-icon-sm w-icon-sm shrink-0 items-center"
              >
                {group.icon}
              </span>
            ) : null}
            <span>{group.label}</span>
          </span>
        );

        if (group.collapsible) {
          return (
            <details
              key={group.id}
              open={open}
              data-slot="admin-nav-group"
              data-group-id={group.id}
              data-testid={groupTestId}
              className="mt-3 first:mt-0"
            >
              <summary className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset">
                {groupLabel}
              </summary>
              <div className="mt-1">
                <NavigationItems items={items} orientation={orientation} surface={surface} />
              </div>
            </details>
          );
        }

        return (
          <section
            key={group.id}
            data-slot="admin-nav-group"
            data-group-id={group.id}
            data-testid={groupTestId}
            className="mt-3 first:mt-0"
          >
            {groupLabel}
            <NavigationItems items={items} orientation={orientation} surface={surface} />
          </section>
        );
      })}
    </nav>
  );
}


/** Client flat navigation; `usePathname` keeps active state live. */
export function NavigationList(props: Omit<FlatNavigationProps, "pathname">) {
  const pathname = usePathname();
  return <FlatNavigation {...props} pathname={pathname} />;
}

/** Client grouped navigation; `usePathname` keeps active state live. */
export function NavigationGroups(props: Omit<GroupedNavigationProps, "pathname">) {
  const pathname = usePathname();
  return <GroupedNavigation {...props} pathname={pathname} />;
}
