import * as React from "react";
import { cn } from "@/lib/cn";
import {
  controlFrame,
  disabledStyles,
  focusRing,
  invalidStyles,
  textareaSize,
} from "./control-styles";

/**
 * Textarea — a multi-line text control.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2. Native `<textarea>` first.
 * Height comes from `rows` (default 3) rather than a fixed utility so content
 * length and density stay independent; `resize` maps to the native CSS property.
 *
 * Accessibility: label/error association belongs to `Field`; `invalid` only sets
 * `aria-invalid` plus the error border.
 */

export type TextareaResize = "none" | "vertical" | "horizontal" | "both";
export type TextareaSize = keyof typeof textareaSize;

export interface TextareaProps extends Omit<
  React.TextareaHTMLAttributes<HTMLTextAreaElement>,
  "rows"
> {
  size?: TextareaSize;
  rows?: number;
  resize?: TextareaResize;
  invalid?: boolean;
}

const resizeClass: Record<TextareaResize, string> = {
  none: "resize-none",
  vertical: "resize-y",
  horizontal: "resize-x",
  both: "resize",
};

export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea(
  {
    className,
    size = "md",
    rows = 3,
    resize = "vertical",
    invalid = false,
    disabled = false,
    "aria-invalid": ariaInvalid,
    ...rest
  },
  ref,
) {
  const isInvalid = invalid || ariaInvalid === true;
  return (
    <textarea
      {...rest}
      ref={ref}
      rows={rows}
      disabled={disabled}
      aria-invalid={isInvalid || undefined}
      data-slot="textarea"
      data-size={size}
      data-state={disabled ? "disabled" : isInvalid ? "invalid" : "default"}
      className={cn(
        controlFrame,
        textareaSize[size],
        resizeClass[resize],
        focusRing,
        disabledStyles,
        isInvalid && invalidStyles,
        className,
      )}
    />
  );
});

Textarea.displayName = "Textarea";
