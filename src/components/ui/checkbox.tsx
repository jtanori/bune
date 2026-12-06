import * as React from "react";
import { cn } from "@/lib/cn";
import { focusRing } from "./control-styles";

/**
 * Checkbox — a boolean choice.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2. The native `<input
 * type="checkbox">` is kept (no `appearance-none` rebuild) so platform
 * semantics, form participation, and screen-reader announcements are untouched;
 * `accent-brand-primary` maps the checked colour to the brand token.
 *
 * Accessibility
 * - The label is a separate `Label`/`Field` element associated through `id`; this
 *   component never renders its own copy, so a link inside the label text cannot
 *   become a toggle target (the checkout-consent invariant).
 * - `invalid` sets `aria-invalid`; the message is rendered and described by
 *   `Field` through `aria-describedby`.
 */
export interface CheckboxProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type" | "size"
> {
  invalid?: boolean;
}

export const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { className, invalid = false, disabled = false, "aria-invalid": ariaInvalid, ...rest },
  ref,
) {
  const isInvalid = invalid || ariaInvalid === true;
  return (
    <input
      {...rest}
      ref={ref}
      type="checkbox"
      disabled={disabled}
      aria-invalid={isInvalid || undefined}
      data-slot="checkbox"
      data-state={disabled ? "disabled" : isInvalid ? "invalid" : "default"}
      className={cn(
        "h-icon-md w-icon-md shrink-0 cursor-pointer rounded-xs border-control accent-brand-primary",
        "disabled:cursor-not-allowed disabled:border-border-disabled",
        isInvalid && "outline outline-1 outline-status-error-border",
        focusRing,
        className,
      )}
    />
  );
});

Checkbox.displayName = "Checkbox";
