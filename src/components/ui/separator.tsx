import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Separator — a decorative or semantic divider.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2. Renders `<hr>` when semantic
 * (a real thematic break, announced as `separator`) and a presentational `<div>`
 * otherwise, so a purely visual line never adds noise to the accessibility tree.
 * `decorative` defaults to `true`; set it to `false` for a true section break.
 */
export interface SeparatorProps extends React.HTMLAttributes<HTMLElement> {
  orientation?: "horizontal" | "vertical";
  decorative?: boolean;
}

export function Separator({
  className,
  orientation = "horizontal",
  decorative = true,
  ...rest
}: SeparatorProps) {
  const classes = cn(
    "shrink-0 bg-border-subtle",
    orientation === "horizontal"
      ? "h-0 w-full border-0 border-t-control border-border-subtle"
      : "h-full w-0 self-stretch border-0 border-l-control border-border-subtle",
    className,
  );

  if (decorative) {
    return (
      <div
        {...rest}
        aria-hidden="true"
        data-slot="separator"
        data-orientation={orientation}
        className={classes}
      />
    );
  }

  return (
    <hr
      {...rest}
      role="separator"
      aria-orientation={orientation}
      data-slot="separator"
      data-orientation={orientation}
      className={classes}
    />
  );
}
