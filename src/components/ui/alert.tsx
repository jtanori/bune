import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { IconButton } from "./icon-button";

/**
 * Alert — a tone-coloured message with an optional title and dismiss control.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 (`Alert`: tone, title, action,
 * dismissible) and §4.6 (toasts are `role="status"` or `role="alert"`).
 *
 * `live`
 * - `"polite"` (default) marks a status region: informational messages that must
 *   not interrupt ("Saved", "Free shipping applied").
 * - `"assertive"` marks an alert region: validation or failure messages that
 *   interrupt.
 * - `"off"` renders no live region, for static page content that is present on
 *   load and must not be re-announced.
 *
 * Dismissal is a client concern supplied by the caller (`onDismiss`); the atom
 * itself stays server-renderable. The dismiss `IconButton` always receives an
 * accessible name from `dismissLabel`.
 */
export const alertVariants = cva("flex gap-inline rounded-card border-control p-card text-sm", {
  variants: {
    tone: {
      neutral: "border-border-subtle bg-surface-muted text-fg-default",
      info: "border-status-info-border bg-status-info-bg text-status-info-fg",
      success: "border-status-success-border bg-status-success-bg text-status-success-fg",
      warning: "border-status-warning-border bg-status-warning-bg text-status-warning-fg",
      danger: "border-status-error-border bg-status-error-bg text-status-error-fg",
    },
  },
  defaultVariants: { tone: "neutral" },
});

export type AlertTone = NonNullable<VariantProps<typeof alertVariants>["tone"]>;

interface AlertBaseProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  tone?: AlertTone;
  title?: React.ReactNode;
  action?: React.ReactNode;
  live?: "polite" | "assertive" | "off";
}

/**
 * `dismissible` and `dismissLabel` are a discriminated pair: a dismiss control
 * without an accessible name is not shippable, so the type makes it impossible
 * to render one without naming it (AC-01/§4.6).
 */
export type AlertProps = AlertBaseProps &
  (
    | { dismissible?: false; onDismiss?: () => void; dismissLabel?: string }
    | { dismissible: true; dismissLabel: string; onDismiss?: () => void }
  );

function DismissGlyph() {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      className="h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      <path
        d="M5 5l10 10M15 5L5 15"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const Alert = React.forwardRef<HTMLDivElement, AlertProps>(function Alert(
  {
    className,
    tone = "neutral",
    title,
    action,
    dismissible = false,
    onDismiss,
    dismissLabel,
    live = "polite",
    children,
    ...rest
  },
  ref,
) {
  const role = live === "assertive" ? "alert" : live === "polite" ? "status" : undefined;
  return (
    <div
      {...rest}
      ref={ref}
      role={role}
      aria-live={live === "off" ? undefined : live}
      data-slot="alert"
      data-tone={tone}
      data-state={dismissible ? "dismissible" : "default"}
      className={cn(alertVariants({ tone }), className)}
    >
      <div className="flex-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn(title && "mt-1")}>{children}</div> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
      {dismissible && dismissLabel ? (
        <IconButton
          size="sm"
          variant="ghost"
          aria-label={dismissLabel}
          onClick={onDismiss}
          className="-mr-1 -mt-1 shrink-0"
        >
          <DismissGlyph />
        </IconButton>
      ) : null}
    </div>
  );
});

Alert.displayName = "Alert";
