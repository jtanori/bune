import * as React from "react";
import { cn } from "@/lib/cn";
import { Card } from "@/components/ui/card";

/**
 * AdminStatCard — one KPI tile on the dashboard.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.6 (`AdminDashboard`: stat cards, recent
 * orders, low stock, jobs health) and `ADMIN_SPEC.md` (dashboard KPIs).
 *
 * Presentation only: the value is a caller-formatted node, so the card never
 * formats money itself and a collaborator view cannot accidentally receive a
 * total it was not given. `tone` is the only visual variant; a route passes
 * `warning`/`danger` when a count crosses its threshold (low stock, failed
 * jobs).
 *
 * `href` turns the whole tile into a link (a real anchor, keyboard-native)
 * instead of attaching a click handler to a `div`.
 */
export type AdminStatTone = "default" | "warning" | "danger" | "success";

export interface AdminStatCardProps {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  /** A short badge beside the label, e.g. a threshold or delta. */
  badge?: React.ReactNode;
  tone?: AdminStatTone;
  href?: string;
  className?: string;
  "data-testid"?: string;
}

const toneClass: Record<AdminStatTone, string> = {
  default: "text-fg-default",
  warning: "text-status-warning",
  danger: "text-status-error",
  success: "text-status-success",
};

export function AdminStatCard({
  label,
  value,
  hint,
  badge,
  tone = "default",
  href,
  className,
  "data-testid": testId,
}: AdminStatCardProps) {
  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-fg-muted">{label}</p>
        {badge}
      </div>
      <p
        data-slot="admin-stat-value"
        className={cn("text-2xl font-semibold tabular-nums", toneClass[tone])}
      >
        {value}
      </p>
      {hint ? <p className="text-xs text-fg-muted">{hint}</p> : null}
    </>
  );

  if (href) {
    return (
      <a
        href={href}
        data-slot="admin-stat-card"
        data-tone={tone}
        data-testid={testId}
        data-stat-tone={tone}
        className={cn(
          "flex flex-col gap-1 rounded-card border-control border-border-subtle bg-surface-card p-card text-fg-default",
          "transition-colors duration-fast ease-standard hover:border-border-interactive hover:bg-surface-hover",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:ring-offset-focus-offset",
          className,
        )}
      >
        {content}
      </a>
    );
  }

  return (
    <Card
      data-slot="admin-stat-card"
      // `Card` owns `data-tone` (it is one of the four surface tones and is
      // never absent), so the card's semantic tone — warning/danger/success,
      // a different axis — goes on its own attribute. The link branch above
      // also sets `data-tone` for backward compatibility; this attribute is
      // the one both branches agree on.
      data-stat-tone={tone}
      data-testid={testId}
      padding="md"
      className={cn("flex flex-col gap-1", className)}
    >
      {content}
    </Card>
  );
}

/**
 * A row/grid wrapper so pages don't re-declare the responsive KPI grid. Kept in
 * this file because it has no independent contract and one real consumer shape.
 */
export function AdminStatGrid({
  children,
  className,
  ...rest
}: {
  children: React.ReactNode;
  className?: string;
  "data-testid"?: string;
}) {
  return (
    <div
      {...rest}
      data-slot="admin-stat-grid"
      className={cn(
        "grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4",
        className,
      )}
    >
      {children}
    </div>
  );
}
