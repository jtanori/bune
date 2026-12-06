import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * ErrorState — a human-readable failure message with a recovery path.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.3 (`ErrorState`: icon + title +
 * description + action). Distinct from `Alert` (§4.2): an `Alert` is an inline
 * message inside a working region, an `ErrorState` replaces the region itself
 * because nothing could be shown.
 *
 * Accessibility
 * - `role="alert"` with `aria-live="assertive"` announces the failure when it
 *   appears; it is the terminal state of the region, so assertiveness is correct.
 * - The message is text, never an error object or stack trace: the route decides
 *   what is safe to show, and this component never stringifies an exception.
 * - `retry` renders as a caller-supplied `Button` so the action stays a real
 *   control rather than a span with a click handler.
 */
export interface ErrorStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Recovery action: a retry `Button` or a support link. */
  action?: React.ReactNode;
  icon?: React.ReactNode;
}

export function ErrorState({
  className,
  title,
  description,
  action,
  icon,
  ...rest
}: ErrorStateProps) {
  return (
    <div
      {...rest}
      role="alert"
      aria-live="assertive"
      data-slot="error-state"
      data-state="error"
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-card border-control border-status-error-border bg-status-error-bg px-card py-8 text-center text-status-error-fg",
        className,
      )}
    >
      {icon ? (
        <span aria-hidden="true" className="inline-flex">
          {icon}
        </span>
      ) : null}
      <p className="text-base font-semibold">{title}</p>
      {description ? <p className="max-w-prose text-sm">{description}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  );
}
