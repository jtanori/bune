import * as React from "react";
import { cn } from "@/lib/cn";
import { AdminPageHeader } from "./admin-page-header";
import { AdminStateRegion, isNonReadyState } from "./admin-state";
import type { AdminTemplateProps } from "./admin-surface-contract";

/**
 * AdminTemplate — the page body contract for every admin screen.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.6 (`AdminList` / `AdminDetail` /
 * `AdminForm` / `AdminSettings` take the same `header` → `summary|filters` →
 * `sections` → `actions` order) and §5.2 (a surface owns layout and region
 * order; the route owns data and the state decision).
 *
 * Regions, in order:
 * 1. `page-header`  — `AdminPageHeader` (breadcrumbs, title, description, actions)
 * 2. `toolbar`      — optional; the filter bar for a list, a sub-nav, or a summary strip
 * 3. `content`      — `children`, the route-provided body
 *
 * States: when `state` is not `ready`, the header still renders (so the page
 * does not jump and the operator keeps the title) and the content region is
 * replaced by the state region. `stateContent[state]` wins when the route has
 * its own copy or a retry control.
 *
 * This component never fetches, authorizes, or inspects data: it receives a
 * `state` that the route decided and renders it. It also accepts no money or
 * role props, so it cannot widen revenue exposure for a collaborator.
 */
export const ADMIN_TEMPLATE_REGIONS = ["page-header", "toolbar", "content"] as const;

export function AdminTemplate({
  title,
  description,
  breadcrumbs,
  actions,
  toolbar,
  state = "ready",
  stateContent,
  stateLabels,
  headingLevel,
  className,
  children,
  ...rest
}: AdminTemplateProps) {
  const nonReady = isNonReadyState(state) ? state : null;

  return (
    <section
      {...rest}
      data-surface="admin-template"
      data-state={state}
      aria-busy={state === "loading" || undefined}
      className={cn("mx-auto flex w-full max-w-content flex-col gap-4", className)}
    >
      <div data-region="page-header">
        <AdminPageHeader
          title={title}
          description={description}
          breadcrumbs={breadcrumbs}
          actions={actions}
          headingLevel={headingLevel}
        />
      </div>

      {toolbar && state === "ready" ? (
        <div data-region="toolbar" data-slot="admin-template-toolbar">
          {toolbar}
        </div>
      ) : null}

      <div data-region="content" data-slot="admin-template-content" className="flex flex-col gap-4">
        {nonReady ? (
          <AdminStateRegion
            state={nonReady}
            labels={stateLabels}
            content={stateContent?.[nonReady]}
          />
        ) : (
          children
        )}
      </div>
    </section>
  );
}
