import * as React from "react";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { PageHeader } from "@/components/ui/page-header";
import type { AdminBreadcrumb } from "./admin-surface-contract";

/**
 * AdminPageHeader — the admin title block: breadcrumbs, title, description, and
 * route-supplied actions.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §4.3 / §5.6 (`AdminPageHeader`: title,
 * description, breadcrumbs, primary/secondary actions). This molecule exists
 * because the admin surface needs one *consistent* header across 20+ pages and
 * because the admin breadcrumb trail is `← Back to …` links rather than a
 * generic `Breadcrumbs` atom — the nearest existing component (`PageHeader`)
 * covers the typography and heading-order contract, so this file composes it
 * instead of re-implementing it.
 *
 * The title is the page's single `h1` (`headingLevel` exists only for a nested
 * use that already has its own `h1`).
 */
export interface AdminPageHeaderProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  breadcrumbs?: readonly AdminBreadcrumb[];
  actions?: React.ReactNode;
  headingLevel?: "h1" | "h2";
}

function Breadcrumbs({ crumbs }: { crumbs: readonly AdminBreadcrumb[] }) {
  if (crumbs.length === 0) return null;
  return (
    <nav aria-label="Breadcrumb" data-slot="admin-breadcrumbs">
      <ol className="flex flex-wrap items-center gap-2 text-xs font-semibold">
        {crumbs.map((crumb, index) => {
          const isLast = index === crumbs.length - 1;
          return (
            <li key={`${crumb.label}-${index}`} className="flex items-center gap-2">
              {crumb.href && !isLast ? (
                <Link
                  href={crumb.href}
                  className="text-fg-link underline-offset-2 hover:text-fg-link-hover hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span aria-current={isLast ? "page" : undefined} className="text-fg-muted">
                  {crumb.label}
                </span>
              )}
              {!isLast ? (
                <span aria-hidden="true" className="text-fg-subtle">
                  /
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export function AdminPageHeader({
  title,
  description,
  breadcrumbs,
  actions,
  headingLevel = "h1",
  className,
  ...rest
}: AdminPageHeaderProps) {
  return (
    <div data-slot="admin-page-header" className={cn(className)} {...rest}>
      <PageHeader
        as={headingLevel}
        title={title}
        description={description}
        breadcrumbs={
          breadcrumbs && breadcrumbs.length > 0 ? <Breadcrumbs crumbs={breadcrumbs} /> : undefined
        }
        actions={actions}
        // The admin chrome already provides the section gap; the header's own
        // bottom space stays, but the outer padding belongs to the template.
        className="pb-4"
      />
    </div>
  );
}
