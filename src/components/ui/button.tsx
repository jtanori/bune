import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { mergeSlotProps } from "./clone-slot";
import { focusRing, glyphSize } from "./control-styles";

/**
 * Button — the single action atom.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2. Server component by default;
 * adding it inside a client component is normal, but the atom itself declares no
 * state, effects, or browser APIs.
 *
 * Accessibility notes
 * - `type` defaults to `"button"`; an accidental form submit needs an explicit
 *   `type="submit"` (§4.2 rule 1, §4.5 forbidden patterns).
 * - `loading` sets `aria-busy`, marks the element `data-state="loading"`, and
 *   blocks activation by intercepting the click before the caller's handler. The
 *   element stays mounted and focusable, so focus is never dropped (§4.2 rule 4).
 * - `disabled` also exposes `aria-disabled` so assistive tech reads the state
 *   even when `asChild` renders a non-button element.
 * - Icon-only usage belongs to `IconButton`, which makes `aria-label` required.
 */

/**
 * Wraps a click handler with the loading guard.
 *
 * Exported so the guard is unit-testable without a DOM: the unit environment is
 * `node`, and mounting a component to dispatch a synthetic click would need a
 * renderer the repository does not install. The component uses this same
 * function, so the test exercises the shipped behaviour.
 */
export function guardActivationWhileLoading<
  Event extends { preventDefault(): void; stopPropagation(): void },
>(loading: boolean, handler?: ((event: Event) => void) | undefined) {
  return (event: Event) => {
    if (loading) {
      // Loading blocks activation but keeps the element mounted and focusable.
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    handler?.(event);
  };
}

export const buttonVariants = cva(
  cn(
    "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap rounded-control border-control font-medium",
    "transition-colors duration-fast ease-standard",
    focusRing,
    "disabled:cursor-not-allowed disabled:border-border-disabled disabled:text-fg-disabled",
  ),
  {
    variants: {
      variant: {
        primary:
          "border-brand-primary bg-brand-primary text-fg-on-brand hover:bg-brand-primary-hover active:bg-brand-primary-active disabled:bg-surface-disabled",
        accent:
          "border-brand-accent bg-brand-accent text-brand-accent-fg hover:brightness-95 active:brightness-90 disabled:bg-surface-disabled disabled:brightness-100",
        secondary:
          "border-action-secondary bg-action-secondary text-action-secondary-fg hover:bg-surface-hover active:bg-surface-selected disabled:bg-surface-disabled",
        outline:
          "border-border-default bg-transparent text-fg-default hover:border-border-interactive hover:bg-surface-hover active:bg-surface-selected disabled:bg-surface-disabled",
        ghost:
          "border-transparent bg-transparent text-fg-default hover:bg-action-ghost-hover active:bg-surface-selected disabled:bg-transparent",
        destructive:
          "border-status-error bg-status-error text-fg-on-status hover:bg-status-error-fg active:bg-status-error-fg disabled:bg-surface-disabled",
        link: "h-auto border-transparent bg-transparent px-0 text-fg-link underline underline-offset-2 hover:text-fg-link-hover active:text-fg-link-hover disabled:bg-transparent disabled:no-underline",
      },
      size: {
        sm: "h-control-sm px-control-padding text-sm",
        md: "h-control-md px-control-padding text-sm",
        lg: "h-control-lg px-control-padding text-base",
        icon: "h-control-md px-0",
      },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export type ButtonVariant = NonNullable<VariantProps<typeof buttonVariants>["variant"]>;
export type ButtonSize = NonNullable<VariantProps<typeof buttonVariants>["size"]>;
export type ButtonTone = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

export interface ButtonProps
  extends
    Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "color">,
    Omit<VariantProps<typeof buttonVariants>, "variant" | "size"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Optional semantic tone hook for data attributes; `variant` owns appearance. */
  tone?: ButtonTone;
  /** Busy state: keeps the element mounted and focusable, blocks activation. */
  loading?: boolean;
  /** Renders a single child element (e.g. a link) with the button's classes. */
  asChild?: boolean;
  startIcon?: React.ReactNode;
  endIcon?: React.ReactNode;
}

function Spinner() {
  return (
    <svg
      className={cn(glyphSize.sm, "animate-spin")}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeOpacity="0.25" strokeWidth="4" />
      <path
        d="M22 12a10 10 0 0 0-10-10"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    className,
    variant = "primary",
    size = "md",
    tone,
    loading = false,
    asChild = false,
    startIcon,
    endIcon,
    disabled = false,
    type = "button",
    children,
    onClick,
    ...rest
  },
  ref,
) {
  const content = (
    <>
      {loading ? <Spinner /> : startIcon}
      {children}
      {!loading && endIcon}
    </>
  );

  const shared = {
    "data-slot": "button",
    "data-variant": variant,
    "data-size": size,
    "data-state": loading ? "loading" : disabled ? "disabled" : "default",
    "aria-busy": loading || undefined,
    "aria-disabled": disabled || loading || undefined,
    // Loading must block activation without unmounting the element (focus is
    // lost when a control unmounts mid-request). `disabled` alone already blocks
    // native activation; this covers `asChild` links too.
    //
    // Only attach a handler when there is one. This module is not
    // `"use client"`, so it can be rendered from a Server Component; an
    // unconditional wrapper would be a function prop reaching a Client
    // Component (`asChild` clones a `next/link`), and React refuses to
    // serialize it: "Event handlers cannot be passed to Client Component
    // props". Every `<Button asChild>` with no `onClick` hit that crash.
    ...(onClick || loading
      ? {
          onClick: guardActivationWhileLoading(
            loading,
            onClick as ((event: React.MouseEvent<HTMLElement>) => void) | undefined,
          ),
        }
      : {}),
    className: cn(buttonVariants({ variant, size }), loading && "cursor-progress", className),
  } as const;

  if (asChild) {
    const child = React.Children.only(children) as React.ReactElement<
      Record<string, unknown> & { className?: string }
    >;
    return mergeSlotProps(child, {
      ...rest,
      ...shared,
      "data-tone": tone,
      "aria-disabled": disabled || loading || undefined,
      // A loading control must stay in the tab order and keep focus, so only an
      // explicit `disabled` removes it from the tab sequence.
      tabIndex: disabled ? -1 : undefined,
    });
  }

  return (
    <button
      {...rest}
      {...shared}
      ref={ref}
      type={type}
      // `disabled` is only the caller's own flag: setting it for `loading` would
      // blur a focused button the moment a request starts (AC-02).
      disabled={disabled}
      data-tone={tone}
      className={shared.className}
    >
      {content}
    </button>
  );
});

Button.displayName = "Button";
