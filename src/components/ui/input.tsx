import * as React from "react";
import { cn } from "@/lib/cn";
import {
  controlFrame,
  controlSize,
  disabledStyles,
  focusRing,
  invalidStyles,
} from "./control-styles";

/**
 * Input — a single-line text control.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2. Native `<input>` first; the
 * type is a closed union so callers cannot smuggle a non-text control (file,
 * checkbox, colour) where a dedicated atom exists.
 *
 * Accessibility notes
 * - No `id`/`htmlFor` logic here: `Field` owns label/control/error association.
 * - `invalid` sets `aria-invalid` and the error border; it never replaces the
 *   message, which `Field` renders and wires through `aria-describedby`.
 * - `startAdornment`/`endAdornment` are decorative containers; the control keeps
 *   its own accessible name from the label.
 */

export type InputType = "text" | "email" | "password" | "number" | "search" | "tel" | "url";
export type InputSize = keyof typeof controlSize;

export interface InputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "size" | "type"
> {
  type?: InputType;
  size?: InputSize;
  invalid?: boolean;
  startAdornment?: React.ReactNode;
  endAdornment?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    className,
    type = "text",
    size = "md",
    invalid = false,
    disabled = false,
    startAdornment,
    endAdornment,
    "aria-invalid": ariaInvalid,
    ...rest
  },
  ref,
) {
  const isInvalid = invalid || ariaInvalid === true;

  const input = (
    <input
      {...rest}
      ref={ref}
      type={type}
      disabled={disabled}
      aria-invalid={isInvalid || undefined}
      data-slot="input"
      data-size={size}
      data-state={disabled ? "disabled" : isInvalid ? "invalid" : "default"}
      className={cn(
        controlFrame,
        controlSize[size],
        focusRing,
        disabledStyles,
        isInvalid && invalidStyles,
        startAdornment && "pl-10",
        endAdornment && "pr-10",
        className,
      )}
    />
  );

  if (!startAdornment && !endAdornment) return input;

  return (
    <span className="relative inline-flex w-full items-center" data-slot="input-group">
      {startAdornment ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-2 inline-flex items-center text-fg-muted"
          data-slot="input-start-adornment"
        >
          {startAdornment}
        </span>
      ) : null}
      {input}
      {endAdornment ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute right-2 inline-flex items-center text-fg-muted"
          data-slot="input-end-adornment"
        >
          {endAdornment}
        </span>
      ) : null}
    </span>
  );
});

Input.displayName = "Input";
