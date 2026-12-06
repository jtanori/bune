import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { focusRing, glyphSize, squareSize } from "./control-styles";

/**
 * IconButton — an icon-only action with a mandatory accessible name.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 ("IconButton: `aria-label`
 * required") and §4.6 ("icon-only buttons require `aria-label`"). The label is
 * enforced at the type level: `aria-label` or `aria-labelledby` must be present.
 * Decorative glyphs passed as `children` are wrapped with `aria-hidden` so the
 * accessible name comes from the label, not from SVG noise.
 */

export const iconButtonVariants = cva(
  cn(
    "inline-flex items-center justify-center rounded-control border-control",
    "transition-colors duration-fast ease-standard",
    focusRing,
    "disabled:cursor-not-allowed disabled:border-border-disabled disabled:text-fg-disabled",
  ),
  {
    variants: {
      variant: {
        solid:
          "border-brand-primary bg-brand-primary text-fg-on-brand hover:bg-brand-primary-hover active:bg-brand-primary-active disabled:bg-surface-disabled",
        outline:
          "border-border-default bg-surface-card text-fg-default hover:border-border-interactive hover:bg-surface-hover active:bg-surface-selected disabled:bg-surface-disabled",
        ghost:
          "border-transparent bg-transparent text-fg-default hover:bg-action-ghost-hover active:bg-surface-selected disabled:bg-transparent",
        destructive:
          "border-transparent bg-transparent text-status-error hover:bg-status-error-bg active:bg-status-error-bg disabled:bg-transparent",
      },
      size: { sm: squareSize.sm, md: squareSize.md, lg: squareSize.lg },
    },
    defaultVariants: { variant: "ghost", size: "md" },
  },
);

type IconButtonAriaName =
  | { "aria-label": string; "aria-labelledby"?: never }
  | { "aria-labelledby": string; "aria-label"?: never };

export type IconButtonProps = Omit<
  React.ButtonHTMLAttributes<HTMLButtonElement>,
  "aria-label" | "aria-labelledby" | "children"
> &
  Omit<VariantProps<typeof iconButtonVariants>, "variant" | "size"> &
  IconButtonAriaName & {
    variant?: NonNullable<VariantProps<typeof iconButtonVariants>["variant"]>;
    size?: NonNullable<VariantProps<typeof iconButtonVariants>["size"]>;
    /** The glyph. Rendered `aria-hidden`; the accessible name is the label. */
    children: React.ReactNode;
    loading?: boolean;
  };

export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    className,
    variant = "ghost",
    size = "md",
    loading = false,
    disabled = false,
    type = "button",
    children,
    onClick,
    ...rest
  },
  ref,
) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-disabled={disabled || loading || undefined}
      data-slot="icon-button"
      data-variant={variant}
      data-size={size}
      data-state={loading ? "loading" : disabled ? "disabled" : "default"}
      className={cn(iconButtonVariants({ variant, size }), loading && "cursor-progress", className)}
      onClick={(event) => {
        if (loading) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        onClick?.(event);
      }}
    >
      <span aria-hidden="true" className={cn("inline-flex", glyphSize[size])}>
        {children}
      </span>
    </button>
  );
});

IconButton.displayName = "IconButton";
