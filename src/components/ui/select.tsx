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
 * Select — a native `<select>`.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 ("native select first; custom
 * listbox later"). A custom listbox is explicitly out of scope for ISS-201: it is
 * an overlay/behaviour primitive and lands with the headless primitive decision.
 *
 * Options come from `options` (data) or `children` (full control, e.g. grouped
 * `optgroup`s); `placeholder` renders a disabled empty option so a required
 * select cannot silently submit its first real value.
 */

export type SelectSize = keyof typeof controlSize;

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps extends Omit<
  React.SelectHTMLAttributes<HTMLSelectElement>,
  "size" | "children"
> {
  size?: SelectSize;
  invalid?: boolean;
  options?: SelectOption[];
  /** Rendered as a hidden empty option; pair with a `defaultValue` of `""`. */
  placeholder?: string;
  children?: React.ReactNode;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    className,
    size = "md",
    invalid = false,
    disabled = false,
    options,
    placeholder,
    children,
    "aria-invalid": ariaInvalid,
    ...rest
  },
  ref,
) {
  const isInvalid = invalid || ariaInvalid === true;
  return (
    <select
      {...rest}
      ref={ref}
      disabled={disabled}
      aria-invalid={isInvalid || undefined}
      data-slot="select"
      data-size={size}
      data-state={disabled ? "disabled" : isInvalid ? "invalid" : "default"}
      className={cn(
        controlFrame,
        controlSize[size],
        "w-full",
        focusRing,
        disabledStyles,
        isInvalid && invalidStyles,
        className,
      )}
    >
      {placeholder !== undefined ? (
        <option value="" disabled>
          {placeholder}
        </option>
      ) : null}
      {options?.map((option) => (
        <option key={option.value} value={option.value} disabled={option.disabled}>
          {option.label}
        </option>
      ))}
      {children}
    </select>
  );
});

Select.displayName = "Select";
