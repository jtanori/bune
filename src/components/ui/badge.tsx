import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

/**
 * Badge — a short status or count pill.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 (`Badge`: tone + size) and
 * §4.5 (`tone` is the semantic colour prop). Text only: the atom never carries a
 * dismiss handler or an icon-only shape, because that would make it a Button and
 * duplicate `IconButton`.
 *
 * `asChild` lets a badge sit inside a link without nesting interactive elements.
 */
export const badgeVariants = cva(
  "inline-flex items-center justify-center gap-1 whitespace-nowrap rounded-pill border-control font-medium",
  {
    variants: {
      tone: {
        neutral: "border-border-subtle bg-surface-muted text-fg-muted",
        brand: "border-brand-primary bg-brand-primary text-fg-on-brand",
        success: "border-status-success-border bg-status-success-bg text-status-success-fg",
        warning: "border-status-warning-border bg-status-warning-bg text-status-warning-fg",
        danger: "border-status-error-border bg-status-error-bg text-status-error-fg",
        info: "border-status-info-border bg-status-info-bg text-status-info-fg",
      },
      size: { sm: "h-badge px-2 text-2xs", md: "h-badge px-2 text-xs" },
    },
    defaultVariants: { tone: "neutral", size: "md" },
  },
);

export type BadgeTone = NonNullable<VariantProps<typeof badgeVariants>["tone"]>;
export type BadgeSize = NonNullable<VariantProps<typeof badgeVariants>["size"]>;

export interface BadgeProps
  extends
    React.HTMLAttributes<HTMLSpanElement>,
    Omit<VariantProps<typeof badgeVariants>, "tone" | "size"> {
  tone?: BadgeTone;
  size?: BadgeSize;
}

export const Badge = React.forwardRef<HTMLSpanElement, BadgeProps>(function Badge(
  { className, tone = "neutral", size = "md", ...rest },
  ref,
) {
  return (
    <span
      {...rest}
      ref={ref}
      data-slot="badge"
      data-tone={tone}
      data-size={size}
      className={cn(badgeVariants({ tone, size }), className)}
    />
  );
});

Badge.displayName = "Badge";
