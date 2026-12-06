import * as React from "react";
import { cn } from "@/lib/cn";
import { focusRing } from "./control-styles";

/**
 * Radio — one option inside a native radio group.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2. Grouping belongs to the
 * caller (a `<fieldset>/<legend>` or `role="radiogroup"` with an accessible name)
 * and to `Field` for a single labelled choice; this atom renders one native
 * `<input type="radio">` so arrow-key navigation between options keeps working.
 *
 * `name` is required: a radio without a group name is not a choice, it is a
 * checkbox with the wrong semantics.
 *
 * Error state: `aria-invalid` is **not** valid on `role="radio"` (a radio is
 * either chosen or not; the group is what can be in error), so this atom renders
 * the error border and `data-state="invalid"` but never the attribute. The group
 * carries `aria-invalid`/`aria-describedby` — pair `Field`'s render-function form
 * with a `<fieldset>`/`role="radiogroup"`, which is also what gives the group its
 * accessible name.
 */
export interface RadioProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type" | "size"
> {
  name: string;
  invalid?: boolean;
}

export const Radio = React.forwardRef<HTMLInputElement, RadioProps>(function Radio(
  { className, invalid = false, disabled = false, "aria-invalid": ariaInvalid, ...rest },
  ref,
) {
  const isInvalid = invalid || ariaInvalid === true;
  return (
    <input
      {...rest}
      ref={ref}
      type="radio"
      disabled={disabled}
      data-slot="radio"
      data-state={disabled ? "disabled" : isInvalid ? "invalid" : "default"}
      className={cn(
        "h-icon-md w-icon-md shrink-0 cursor-pointer accent-brand-primary",
        "disabled:cursor-not-allowed",
        isInvalid && "outline outline-1 outline-status-error-border",
        focusRing,
        className,
      )}
    />
  );
});

Radio.displayName = "Radio";
