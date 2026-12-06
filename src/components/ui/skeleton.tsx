import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Skeleton — a loading placeholder that holds layout.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2. It reserves the final box, so
 * content arrival does not shift the page. `width`/`height` are deliberately not
 * props: pass Tailwind sizing utilities through `className` (e.g. `h-4 w-full`)
 * so the placeholder mirrors the real element's layout classes.
 *
 * Accessibility
 * - The placeholder is `aria-hidden`; the loading state itself is announced by a
 *   `Spinner`/`role="status"` region or the surface's loading state, not by a
 *   fake element.
 * - The pulse animation is non-essential and collapses under
 *   `prefers-reduced-motion` via `globals.css`.
 */
export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Renders a circle for avatars and icon placeholders. */
  circle?: boolean;
}

export function Skeleton({ className, circle = false, ...rest }: SkeletonProps) {
  return (
    <div
      {...rest}
      aria-hidden="true"
      data-slot="skeleton"
      className={cn(
        "animate-pulse bg-skeleton-base",
        circle ? "rounded-full" : "rounded-skeleton",
        className,
      )}
    />
  );
}
