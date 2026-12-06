import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Label — the programmatic name for a control.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2. Renders a native `<label>`
 * and associates through `htmlFor`; `Field` supplies the id so a caller never
 * has to invent or duplicate one.
 *
 * The required marker is `aria-hidden` and therefore decorative: the control's
 * `required`/`aria-required` carries the real information, so a screen reader
 * does not hear "asterisk".
 */
export interface LabelProps extends React.LabelHTMLAttributes<HTMLLabelElement> {
  required?: boolean;
  /** Optional hint text rendered after the label text. */
  hint?: React.ReactNode;
}

export const Label = React.forwardRef<HTMLLabelElement, LabelProps>(function Label(
  { className, required = false, hint, children, ...rest },
  ref,
) {
  return (
    <label
      {...rest}
      ref={ref}
      data-slot="label"
      data-state={required ? "required" : "default"}
      className={cn(
        "inline-flex items-center gap-1 text-sm font-medium text-fg-default",
        className,
      )}
    >
      {children}
      {required ? (
        <span aria-hidden="true" className="text-status-error">
          *
        </span>
      ) : null}
      {hint ? <span className="text-fg-muted">{hint}</span> : null}
    </label>
  );
});

Label.displayName = "Label";
