import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * AdminTabNav — a link-based section switch (account tabs, session
 * upcoming/past/all, product-edit Details/Prompts).
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.6 (admin list/detail section switch) and
 * the reason `AdminTabNav` is a molecule rather than a local `<nav>`: the same
 * pill group is copied on the account page, the sessions list, the contact
 * inbox, and the configuration tiers, with three different broken variants
 * (`bg-zinc-900` vs `bg-slate-900`, `font-bold` vs `font-semibold`).
 *
 * Two modes, one visual:
 * - `links`: each tab is a real `<a>`/`Link` with `href` (server-side
 *   navigation; the route decides which tab is current). This is the default and
 *   covers every admin/account usage.
 * - `buttons`: caller-supplied `onClick` for the one client tab container (the
 *   product-edit tabs). The caller owns state and ARIA (`role="tablist"`).
 *
 * Current state is `aria-current="page"` on a link, or `aria-selected` on a
 * button, so a test can assert selection without reading classes.
 *
 * Known limitation (deliberate, not silent): with `kind="tabs"` the strip wires
 * `role="tab"`/`id`/`aria-controls` and the caller's panel points back with
 * `aria-labelledby`, but there is **no roving tabindex / arrow-key navigation**.
 * Every tab is a normal tab stop, so the strip is operable with Tab and
 * readable by a screen reader; it is not the full WAI-ARIA tabs keyboard
 * pattern. Adding roving focus means owning focus state in the atom, which is a
 * behaviour change worth doing on purpose rather than as a review fix.
 */

export interface AdminTabItem {
  id: string;
  label: React.ReactNode;
  href?: string;
  current?: boolean;
  onClick?: () => void;
  testId?: string;
  /**
   * `id` of the panel this tab controls. Required for the `buttons`/`tabs`
   * mode to be a valid ARIA tab pattern: without `aria-controls` on the tab and
   * `aria-labelledby` on the panel, assistive technology cannot move between
   * the two. Link mode ignores it.
   */
  controls?: string;
}

export interface AdminTabNavProps {
  items: readonly AdminTabItem[];
  /** Prefix for generated tab/panel ids when `item.controls` is not given. */
  idPrefix?: string;
  /** Accessible name for the nav landmark; required for a real list of tabs. */
  label: string;
  mode?: "links" | "buttons";
  /**
   * `navigation` (default) marks the group as a nav landmark with
   * `aria-current="page"`. `tabs` upgrades it to `role="tablist"`/`role="tab"`
   * for the one client container that swaps panels without a URL change.
   */
  kind?: "navigation" | "tabs";
  className?: string;
  "data-testid"?: string;
}

const baseTabClass =
  "inline-flex h-control-sm items-center rounded-control px-control-x text-xs font-semibold transition-colors duration-fast ease-standard focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset";

function tabClass(current: boolean | undefined): string {
  return cn(
    baseTabClass,
    current
      ? "bg-surface-inverse text-fg-inverse"
      : "text-fg-muted hover:bg-surface-hover hover:text-fg-default",
  );
}

export function AdminTabNav({
  items,
  label,
  mode = "links",
  kind = "navigation",
  idPrefix = "admin-tab",
  className,
  "data-testid": testId,
}: AdminTabNavProps) {
  return (
    <nav
      aria-label={label}
      data-slot="admin-tab-nav"
      data-mode={mode}
      data-kind={kind}
      className={className}
    >
      <ul
        className="flex flex-wrap items-center gap-1"
        role={kind === "tabs" ? "tablist" : undefined}
        data-testid={testId}
      >
        {items.map((item) => (
          <li key={item.id}>
            {mode === "buttons" || !item.href ? (
              <button
                type="button"
                id={kind === "tabs" ? `${idPrefix}-${item.id}` : undefined}
                role={kind === "tabs" ? "tab" : undefined}
                onClick={item.onClick}
                aria-selected={kind === "tabs" ? Boolean(item.current) : undefined}
                aria-controls={kind === "tabs" ? item.controls : undefined}
                data-testid={item.testId}
                data-current={item.current ? "true" : undefined}
                className={tabClass(item.current)}
              >
                {item.label}
              </button>
            ) : (
              <Link
                href={item.href}
                aria-current={item.current ? "page" : undefined}
                data-testid={item.testId}
                data-current={item.current ? "true" : undefined}
                className={tabClass(item.current)}
              >
                {item.label}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </nav>
  );
}
