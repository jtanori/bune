import * as React from "react";
import { cn } from "@/lib/cn";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * AdminFormSection — one titled, bordered block of an admin page or form.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.6 (`AdminForm`: `header`, `sections`,
 * `errors`, `actions`; `AdminSettings`: sectioned forms). It replaces the
 * hand-copied `rounded-xl border border-zinc-200 bg-white p-6` wrapper on ~20
 * admin files with a `Card`, so padding, radius, border, and the compact
 * density geometry come from tokens.
 *
 * - `title` renders an `h2` by default (the page owns the `h1`);
 *   `headingLevel` covers a section nested inside another section.
 * - `actions` is the section's *own* action row (e.g. drain queue), rendered in
 *   the header. Page-level actions belong to `AdminTemplate`.
 * - `flush` removes the padding for an edge-to-edge table or list.
 * - `footer` is for a form's submit row; keep page-level actions out of it.
 */
export interface AdminFormSectionProps {
  /** `muted` marks a completed/finished block; it only changes the surface token. */
  tone?: "default" | "muted";
  title?: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  footer?: React.ReactNode;
  headingLevel?: "h2" | "h3" | "h4";
  flush?: boolean;
  className?: string;
  children?: React.ReactNode;
  "data-testid"?: string;
  /**
   * Extra `data-*` passthrough (e.g. `data-source` on the settings rows, which
   * tells the operator whether a value came from the environment or the DB).
   * The card already owns `data-region` / `data-form-section`, so those two are
   * not overridable.
   */
  "data-source"?: string;
  [key: `data-${string}`]: string | undefined;
}

export function AdminFormSection({
  tone = "default",
  title,
  description,
  actions,
  footer,
  headingLevel = "h2",
  flush = false,
  className,
  children,
  "data-testid": testId,
  ...rest
}: AdminFormSectionProps) {
  const hasHeader = Boolean(title || description || actions);
  const dataAttributes = Object.fromEntries(
    Object.entries(rest).filter(([key]) => key.startsWith("data-")),
  );
  return (
    <Card
      {...dataAttributes}
      data-region="sections"
      data-form-section="true"
      data-testid={testId}
      tone={tone}
      padding={flush ? "none" : "md"}
      className={cn("flex flex-col gap-3", className)}
    >
      {hasHeader ? (
        <CardHeader
          className={cn(
            "flex-col gap-2 border-b-control border-border-subtle pb-3 sm:flex-row sm:items-start sm:justify-between",
            flush && "px-card pt-card",
          )}
        >
          <div className="flex min-w-0 flex-col gap-1">
            {title ? (
              <CardTitle as={headingLevel} className="text-base">
                {title}
              </CardTitle>
            ) : null}
            {description ? <p className="text-xs text-fg-muted">{description}</p> : null}
          </div>
          {actions ? (
            <div
              data-slot="admin-section-actions"
              className="flex shrink-0 flex-wrap items-center gap-inline"
            >
              {actions}
            </div>
          ) : null}
        </CardHeader>
      ) : null}
      <CardContent className={cn("flex flex-col gap-3", flush && "p-0")}>{children}</CardContent>
      {footer ? (
        <div
          data-slot="admin-section-footer"
          className={cn(
            "flex flex-wrap items-center justify-end gap-inline border-t-control border-border-subtle pt-3",
            flush && "px-card pb-card",
          )}
        >
          {footer}
        </div>
      ) : null}
    </Card>
  );
}
