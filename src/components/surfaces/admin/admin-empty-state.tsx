import * as React from "react";
import { cn } from "@/lib/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import Link from "next/link";

/**
 * AdminEmptyState — the "no rows" region for an admin list.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.6 (`AdminEmptyState`: message +
 * create/import action) and §5.4 (an empty region explains why and offers the
 * next action; never a blank region).
 *
 * Reuses `EmptyState` for the box and copy so the two cannot drift. The admin
 * difference is the action: an operator's empty list almost always has a create
 * path, so this molecule takes a `create` link label + href and renders it as a
 * `Button asChild` rather than asking every page to build one.
 */
export interface AdminEmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title: string;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  /** Create/import action label; omit for a read-only list. */
  createLabel?: string;
  createHref?: string;
  /** A route-supplied action node; wins over `createLabel`/`createHref`. */
  action?: React.ReactNode;
}

export function AdminEmptyState({
  title,
  description,
  icon,
  createLabel,
  createHref,
  action,
  className,
  ...rest
}: AdminEmptyStateProps) {
  const resolvedAction =
    action ??
    (createLabel && createHref ? (
      <Button asChild variant="primary" size="sm">
        <Link href={createHref}>{createLabel}</Link>
      </Button>
    ) : undefined);

  return (
    <EmptyState
      {...rest}
      data-slot="admin-empty-state"
      className={cn("border-dashed", className)}
      title={title}
      description={description}
      icon={icon}
      action={resolvedAction}
    />
  );
}
