import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";

/**
 * Card — a surface container with padding and optional interactivity.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 (`Card`: surface, padding,
 * interactive/selected). Composition is explicit subcomponents (`CardHeader`,
 * `CardTitle`, `CardDescription`, `CardContent`, `CardFooter`), never
 * children-sniffing (§4.5).
 *
 * `interactive` adds hover/focus affordances only; it does not add a click
 * handler. A clickable card must be a link or button wrapper so keyboard users
 * get native activation — the atom never pretends a `div` is a control.
 */
export const cardVariants = cva("rounded-card border-control border-border-subtle", {
  variants: {
    tone: {
      default: "bg-surface-card text-fg-default",
      muted: "bg-surface-muted text-fg-default",
      sunken: "bg-surface-sunken text-fg-default",
      inverse: "bg-surface-inverse text-fg-inverse border-border-inverse",
    },
    padding: { none: "p-0", sm: "p-2", md: "p-card", lg: "p-6" },
    elevation: { none: "shadow-none", xs: "shadow-xs", sm: "shadow-sm", md: "shadow-md" },
    interactive: {
      true: "transition-colors duration-fast ease-standard hover:border-border-interactive hover:bg-surface-hover focus-within:border-border-interactive",
      false: "",
    },
    selected: { true: "border-border-interactive bg-surface-selected", false: "" },
  },
  defaultVariants: {
    tone: "default",
    padding: "md",
    elevation: "xs",
    interactive: false,
    selected: false,
  },
});

export type CardTone = NonNullable<VariantProps<typeof cardVariants>["tone"]>;
export type CardPadding = NonNullable<VariantProps<typeof cardVariants>["padding"]>;

export interface CardProps
  extends
    React.HTMLAttributes<HTMLDivElement>,
    Omit<VariantProps<typeof cardVariants>, "interactive" | "selected"> {
  tone?: CardTone;
  padding?: CardPadding;
  interactive?: boolean;
  selected?: boolean;
}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(function Card(
  {
    className,
    tone,
    padding = "md",
    elevation = "xs",
    interactive = false,
    selected = false,
    ...rest
  },
  ref,
) {
  return (
    <div
      {...rest}
      ref={ref}
      data-slot="card"
      // `tone` always resolves, so `data-tone` is never absent — a Card is
      // always one of the four surface tones. A consumer with a different tone
      // axis must not route it through this attribute; see `AdminStatCard`,
      // which carries its own `data-stat-tone`.
      data-tone={tone ?? "default"}
      data-padding={padding}
      data-state={selected ? "selected" : "default"}
      aria-selected={selected || undefined}
      className={cn(
        cardVariants({ tone: tone ?? "default", padding, elevation, interactive, selected }),
        className,
      )}
    />
  );
});

Card.displayName = "Card";

export const CardHeader = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  function CardHeader({ className, ...rest }, ref) {
    return (
      <div
        {...rest}
        ref={ref}
        data-slot="card-header"
        className={cn("flex flex-col gap-1 pb-3", className)}
      />
    );
  },
);
CardHeader.displayName = "CardHeader";

export const CardTitle = React.forwardRef<
  HTMLHeadingElement,
  React.HTMLAttributes<HTMLHeadingElement> & { as?: "h2" | "h3" | "h4" | "h5" | "h6" }
>(function CardTitle({ className, as: Heading = "h3", ...rest }, ref) {
  return (
    <Heading
      {...rest}
      ref={ref}
      data-slot="card-title"
      className={cn("text-lg font-semibold text-fg-default", className)}
    />
  );
});
CardTitle.displayName = "CardTitle";

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(function CardDescription({ className, ...rest }, ref) {
  return (
    <p
      {...rest}
      ref={ref}
      data-slot="card-description"
      className={cn("text-sm text-fg-muted", className)}
    />
  );
});
CardDescription.displayName = "CardDescription";

export const CardContent = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  function CardContent({ className, ...rest }, ref) {
    return (
      <div {...rest} ref={ref} data-slot="card-content" className={cn("text-sm", className)} />
    );
  },
);
CardContent.displayName = "CardContent";

export const CardFooter = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  function CardFooter({ className, ...rest }, ref) {
    return (
      <div
        {...rest}
        ref={ref}
        data-slot="card-footer"
        className={cn("flex items-center gap-inline pt-3", className)}
      />
    );
  },
);
CardFooter.displayName = "CardFooter";
