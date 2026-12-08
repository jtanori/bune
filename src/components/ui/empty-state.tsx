import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * EmptyState — explains why a region has no content and offers its next action.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.3 (`EmptyState`: icon + title +
 * description + action + secondary action). The issue lists it under
 * `src/components/ui/` for ISS-201, and the manifest records its true layer.
 *
 * Composition is by props, not imports: the action nodes and `icon` are supplied
 * by the caller, so this file stays independent of `Button`/`IconButton` and
 * cannot become a second action implementation. Pass a `Button` (usually
 * `variant="primary"`) or a link.
 *
 * Two actions, because the useful empty states need both: a filtered list offers
 * "reset filters" *and* "browse everything", and an empty cart offers "keep
 * shopping" *and* "view the cart". `secondaryAction` renders as a real control
 * beside the primary one and never replaces it.
 *
 * Copy is passed in — the molecule never calls `useTranslations` (§4.8).
 */
export interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  icon?: React.ReactNode;
  /** Primary action: a `Button`, `Button asChild` link, or nothing. */
  action?: React.ReactNode;
  /** Optional second action, rendered after the primary one. */
  secondaryAction?: React.ReactNode;
}

export function EmptyState({
  className,
  title,
  description,
  icon,
  action,
  secondaryAction,
  ...rest
}: EmptyStateProps) {
  return (
    <div
      {...rest}
      data-slot="empty-state"
      data-state="empty"
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-card border-control border-dashed border-border-default bg-surface-muted px-card py-8 text-center",
        className,
      )}
    >
      {icon ? (
        <span aria-hidden="true" className="inline-flex text-fg-subtle">
          {icon}
        </span>
      ) : null}
      <p className="text-base font-semibold text-fg-default">{title}</p>
      {description ? <p className="max-w-prose text-sm text-fg-muted">{description}</p> : null}
      {action || secondaryAction ? (
        <div className="mt-2 flex flex-wrap items-center justify-center gap-inline">
          {action}
          {secondaryAction}
        </div>
      ) : null}
    </div>
  );
}
