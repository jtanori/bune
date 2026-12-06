import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * PageHeader — the title block at the top of a page or region.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.3 (`PageHeader`: title,
 * description, actions, breadcrumbs). It renders the document's `<h1>` by
 * default; a nested use passes `as="h2"` so heading order stays valid (§4.6).
 *
 * `breadcrumbs` is a caller-supplied node (the `Breadcrumbs` molecule owns the
 * trail's own semantics). `actions` are caller-supplied `Button`s — this
 * component never decides what the primary action is.
 */
export interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  breadcrumbs?: React.ReactNode;
  actions?: React.ReactNode;
  as?: "h1" | "h2" | "h3";
}

export function PageHeader({
  className,
  title,
  description,
  breadcrumbs,
  actions,
  as: Heading = "h1",
  ...rest
}: PageHeaderProps) {
  return (
    <header
      {...rest}
      data-slot="page-header"
      className={cn("flex flex-col gap-2 pb-section", className)}
    >
      {breadcrumbs ? <div data-slot="page-header-breadcrumbs">{breadcrumbs}</div> : null}
      <div className="flex flex-wrap items-start justify-between gap-inline">
        <div className="flex min-w-0 flex-col gap-1">
          <Heading className="font-heading text-2xl font-semibold tracking-heading text-fg-default">
            {title}
          </Heading>
          {description ? <p className="max-w-prose text-sm text-fg-muted">{description}</p> : null}
        </div>
        {actions ? (
          <div
            data-slot="page-header-actions"
            className="flex shrink-0 flex-wrap items-center gap-inline"
          >
            {actions}
          </div>
        ) : null}
      </div>
    </header>
  );
}
