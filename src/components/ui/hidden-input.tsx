import * as React from "react";

/**
 * NativeHiddenInput — the one raw `<input>` the design system keeps on purpose.
 *
 * `Input` narrows `type` to the visible control types ("hidden" is not among
 * them), because a hidden field has no label, no hint, no error, and no focus:
 * every `Field` rule around `Input` would be inapplicable. It is still a form
 * participant, so it needs a home that is honest about being different rather
 * than an `Input` with a widened prop type.
 *
 * Design-system audit note: `scripts/audit/design-system.ts` counts raw
 * `<input>` elements because a hand-rolled *control* drifts from the shared
 * styling. A hidden field carries no styling at all, so this component renders
 * it and the audit allowlist does not need to grow for every route that posts a
 * locale or an opaque id.
 */
export type NativeHiddenInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type"
>;

export const NativeHiddenInput = React.forwardRef<HTMLInputElement, NativeHiddenInputProps>(
  function NativeHiddenInput(props, ref) {
    return <input {...props} ref={ref} type="hidden" data-slot="hidden-input" />;
  },
);

NativeHiddenInput.displayName = "NativeHiddenInput";
