import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * VisuallyHidden — content for assistive technology only.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 (utilities). It uses Tailwind's
 * `sr-only` (clip + 1px box) rather than `display: none`/`visibility: hidden`,
 * which would remove the content from the accessibility tree too.
 *
 * Use it for a heading that gives a region its name, a supplementary label, or an
 * announced count — never to hide content sighted users need.
 */
export type VisuallyHiddenProps = React.HTMLAttributes<HTMLSpanElement>;

export function VisuallyHidden({ className, ...rest }: VisuallyHiddenProps) {
  return <span {...rest} data-slot="visually-hidden" className={cn("sr-only", className)} />;
}
