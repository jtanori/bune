import * as React from "react";
import { cn } from "@/lib/cn";
import { focusRing } from "./control-styles";

/**
 * Switch — an immediate on/off setting.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2. Built on a native checkbox
 * with `role="switch"`, which is the recommended ARIA pattern: the input keeps
 * keyboard and form semantics, `aria-checked` reports on/off, and the visible
 * track/thumb are decorative spans.
 *
 * Use `Checkbox` for a choice confirmed later by submit; use `Switch` for a
 * setting that applies immediately.
 *
 * A `label` is required: a switch with no visible text needs an accessible name
 * from somewhere, and requiring it here keeps the atom honest.
 */
export interface SwitchProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type" | "size" | "role"
> {
  label: string;
  /** Hides the visible label but keeps it as the accessible name. */
  hideLabel?: boolean;
}

export const Switch = React.forwardRef<HTMLInputElement, SwitchProps>(function Switch(
  { className, label, hideLabel = false, id, disabled = false, ...rest },
  ref,
) {
  const generatedId = React.useId();
  const switchId = id ?? generatedId;
  const labelId = `${switchId}-label`;
  return (
    <span className="inline-flex items-center gap-inline" data-slot="switch">
      <span className="relative inline-flex items-center">
        <input
          {...rest}
          ref={ref}
          id={switchId}
          type="checkbox"
          role="switch"
          disabled={disabled}
          aria-labelledby={labelId}
          aria-disabled={disabled || undefined}
          className={cn(
            "peer h-icon-lg w-avatar-lg shrink-0 cursor-pointer appearance-none rounded-pill border-control border-border-default bg-surface-sunken",
            "transition-colors duration-fast ease-standard",
            "checked:border-brand-primary checked:bg-brand-primary",
            "disabled:cursor-not-allowed disabled:border-border-disabled disabled:bg-surface-disabled",
            focusRing,
            className,
          )}
        />
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute left-0.5 top-1/2 h-icon-md w-icon-md -translate-y-1/2 rounded-full bg-surface-card shadow-xs",
            "transition-transform duration-fast ease-standard peer-checked:translate-x-6",
          )}
        />
      </span>
      <label
        id={labelId}
        htmlFor={switchId}
        data-slot="switch-label"
        className={cn("text-sm text-fg-default", hideLabel && "sr-only")}
      >
        {label}
      </label>
    </span>
  );
});

Switch.displayName = "Switch";
