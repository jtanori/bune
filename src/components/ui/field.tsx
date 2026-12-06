import * as React from "react";
import { cn } from "@/lib/cn";
import { mergeSlotProps } from "./clone-slot";
import { Label } from "./label";

/**
 * Field — label, control, hint, and error as one associated unit.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 ("Field: label + control +
 * hint + error; owns `id`/`aria-describedby`") and the acceptance criterion
 * `AC-03` of ISS-201.
 *
 * This atom is the only place that generates ids for form controls:
 * - `id` is `useId()` unless the caller supplies one (stable across server and
 *   client render, unlike a random value generated per render).
 * - `aria-describedby` lists the hint id and the error id, in that order, and is
 *   omitted entirely when neither exists.
 * - `aria-invalid` is `true` only when an `error` is present; the error element
 *   carries `role="alert"` so a message that appears after validation is
 *   announced without moving focus.
 * - `required` is forwarded so the control and the visible marker cannot drift.
 *
 * `children` may be a control element (association props are cloned onto it) or
 * a render function receiving those props. The render-function form exists for
 * controls that build their own DOM, and both forms use the same id/aria values.
 */

export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
  required?: boolean;
  invalid: boolean;
}

export interface FieldProps {
  /** Visible label text. Omit only when the control is labelled elsewhere. */
  label?: React.ReactNode;
  /** Helper text rendered under the control and referenced by `aria-describedby`. */
  hint?: React.ReactNode;
  /** Error text. Presence implies `aria-invalid` and is announced via `role="alert"`. */
  error?: React.ReactNode;
  required?: boolean;
  /** Explicit control id; defaults to a generated one. */
  htmlFor?: string;
  className?: string;
  /** Extra description ids owned by the caller, appended after the field's own. */
  describedBy?: string;
  children: React.ReactNode | ((props: FieldControlProps) => React.ReactNode);
}

export function Field({
  label,
  hint,
  error,
  required = false,
  htmlFor,
  className,
  describedBy,
  children,
}: FieldProps) {
  const generatedId = React.useId();
  const controlId = htmlFor ?? generatedId;
  const hintId = `${controlId}-hint`;
  const errorId = `${controlId}-error`;
  const invalid = Boolean(error);

  const describedByIds = [
    hint ? hintId : null,
    invalid ? errorId : null,
    describedBy ?? null,
  ].filter((value): value is string => Boolean(value));

  const controlProps: FieldControlProps = {
    id: controlId,
    "aria-describedby": describedByIds.length ? describedByIds.join(" ") : undefined,
    "aria-invalid": invalid ? true : undefined,
    "aria-required": required || undefined,
    required,
    invalid,
  };

  let control: React.ReactNode;
  if (typeof children === "function") {
    control = children(controlProps);
  } else if (React.isValidElement(children)) {
    control = mergeSlotProps(
      children as React.ReactElement<Record<string, unknown> & { className?: string }>,
      controlProps as unknown as Record<string, unknown>,
    );
  } else {
    control = children;
  }

  return (
    <div
      data-slot="field"
      data-state={invalid ? "invalid" : required ? "required" : "default"}
      className={cn("flex flex-col gap-1", className)}
    >
      {label ? (
        <Label htmlFor={controlId} required={required}>
          {label}
        </Label>
      ) : null}
      {control}
      {hint ? (
        <p id={hintId} data-slot="field-hint" className="text-xs text-fg-muted">
          {hint}
        </p>
      ) : null}
      {invalid ? (
        <p
          id={errorId}
          data-slot="field-error"
          role="alert"
          className="text-xs font-medium text-status-error"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
