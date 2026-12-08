import * as React from "react";
import { cn } from "@/lib/cn";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { AdminStatCard } from "@/components/surfaces/admin/admin-stat-card";
import { AdminStateRegion, isNonReadyState } from "@/components/surfaces/admin/admin-state";
import type { AccountRegion, AccountSurfaceProps } from "./account-surface-contract";

/**
 * AccountSurface — the customer account page body contract (ISS-203).
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.3 `Account` (`nav`, `overview`,
 * `sessions`, `orders`, `deliverables`, `security`) and §5.6 (the portal
 * surface family). It is the account sibling of `AdminTemplate`: one header,
 * one tab switch, one section column.
 *
 * The route renders this and passes only:
 * - a pre-formatted identity line and header utilities (admin link, sign-out);
 * - the tab list (href + label, all translated by the route);
 * - the content for the tab regions it owns, or a `slots` replacement.
 *
 * It never reads the session, the user row, or the MFA secret, and it accepts no
 * money props: an order's amount arrives as a formatted node inside the rows the
 * route builds (AC-03 by construction, not by convention).
 */
export const ACCOUNT_SURFACE_REGIONS = [
  "nav",
  "overview",
  "sessions",
  "orders",
  "deliverables",
  "security",
] as const;

export function AccountSurface({
  title,
  identity,
  utilities,
  activeTab,
  tabs,
  navLabel,
  metrics,
  overview,
  sessions,
  orders,
  deliverables,
  security,
  slots,
  state = "ready",
  stateContent,
  stateLabels,
  className,
  children,
  ...rest
}: AccountSurfaceProps) {
  const nonReady = isNonReadyState(state) ? state : null;

  // Own-property only: `activeTab` comes from `?tab=`, and a bare
  // `regionContent[activeTab]` lookup resolves `__proto__`, `constructor`, and
  // `toString` to `Object.prototype` members — truthy values that React then
  // tries to render as a child, which throws. A `Map` has no prototype chain to
  // fall through, so an unknown tab is simply absent.
  const regionContent = new Map<string, React.ReactNode>([
    ["overview", slots?.overview ?? overview],
    ["sessions", slots?.sessions ?? sessions],
    ["orders", slots?.orders ?? orders],
    ["deliverables", slots?.deliverables ?? deliverables],
    ["security", slots?.security ?? security],
  ]);

  // Same for `slots`: it is a plain object, so only take a value the caller
  // actually defined for a concrete region.
  const activeLabel = tabs.find((tab) => tab.id === activeTab)?.label ?? activeTab;
  const body = nonReady ? null : regionContent.get(activeTab);

  return (
    <section
      {...rest}
      data-surface="account"
      data-state={state}
      data-active-tab={activeTab}
      aria-busy={state === "loading" || undefined}
      className={cn("mx-auto flex w-full max-w-content flex-col gap-6", className)}
    >
      <header
        data-region="header"
        data-slot="account-header"
        className="flex flex-wrap items-start justify-between gap-4 border-b-control border-border-subtle pb-6"
      >
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-fg-default">{title}</h1>
          {identity ? <p className="text-sm text-fg-muted">{identity}</p> : null}
        </div>
        {utilities ? (
          <div data-slot="account-utilities" className="flex flex-wrap items-center gap-inline">
            {utilities}
          </div>
        ) : null}
      </header>

      <div data-region="nav" data-slot="account-nav">
        {/* `slots.nav` replaces the whole tab strip, which is what the prop
            contract promises for every region. Falling back to the built-in
            nav keeps every existing caller unchanged. */}
        {slots?.nav ?? <AdminTabNav label={navLabel} items={tabs} />}
      </div>

      {nonReady ? (
        <AdminStateRegion
          state={nonReady}
          labels={stateLabels}
          content={stateContent?.[nonReady]}
        />
      ) : (
        <div
          data-region={activeTab}
          data-slot="account-region"
          className="flex flex-col gap-4"
          aria-label={typeof activeLabel === "string" ? activeLabel : undefined}
          role="region"
        >
          {/* A supplied `slots.overview` replaces the region outright; the
              default metrics must not render alongside it, or the override is
              additive rather than a replacement. */}
          {activeTab === "overview" && !slots?.overview && metrics?.length ? (
            <div data-slot="account-overview" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {metrics.map((metric) => (
                <AdminStatCard
                  key={metric.id}
                  label={metric.label}
                  value={metric.value}
                  data-testid={metric.testId}
                />
              ))}
            </div>
          ) : null}
          {body}
          {children}
        </div>
      )}
    </section>
  );
}
