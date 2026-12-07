import * as React from "react";
import { cn } from "@/lib/cn";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import type { AdminStateLabels, SurfaceState } from "./admin-surface-contract";

/**
 * Default non-ready regions for the admin surfaces (ISS-203).
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.4 (states) and §5.5 rule 6 (a region's
 * fallback renders a complete region, never `null`).
 *
 * The route owns the decision to show a state; this module only ensures that
 * `loading`, `empty`, `error`, and `unauthorized` are never a blank region when
 * a route asks for one without supplying its own content. Every default is a
 * real component from the atom library, and copy is passed in by the route so a
 * surface never performs an i18n lookup.
 */

/** Last-resort copy, used only if a route supplies no localized label. */
export const ADMIN_STATE_DEFAULT_LABELS: Required<AdminStateLabels> = {
  loading: "Loading…",
  empty: "Nothing to show yet.",
  error: "This section could not be loaded. Try again, or contact support.",
  unauthorized: "You do not have access to this section.",
};

const NON_READY_STATES = ["loading", "empty", "error", "unauthorized"] as const;

export function isNonReadyState(
  state: SurfaceState | undefined,
): state is Exclude<SurfaceState, "ready"> {
  return state === "loading" || state === "empty" || state === "error" || state === "unauthorized";
}

export interface AdminStateRegionProps {
  state: Exclude<SurfaceState, "ready">;
  labels?: AdminStateLabels;
  /** Replaces the whole default region for this state. */
  content?: React.ReactNode;
  /**
   * Recovery control for `error`/`unauthorized` (a retry `Button` or a support
   * link). The surface cannot build one itself: it has no access to the route's
   * retry function and no translations of its own.
   */
  action?: React.ReactNode;
  className?: string;
}

/**
 * Renders one non-ready admin region.
 *
 * - `loading` reserves the layout with skeletons and announces through a
 *   labelled `Spinner`, so it is not a purely visual cue.
 * - `empty` is an `EmptyState` (explanation + optional action).
 * - `error` is an `ErrorState` (`role="alert"`, human copy, recovery action).
 * - `unauthorized` reuses `ErrorState` with the denial copy: the region is
 *   terminal, and the route has already decided no data may be shown.
 */
export function AdminStateRegion({
  state,
  labels,
  content,
  action,
  className,
}: AdminStateRegionProps) {
  if (content !== undefined && content !== null) {
    return (
      <div data-slot="admin-state-content" data-state={state}>
        {content}
      </div>
    );
  }

  // Per-key `??` rather than a spread: `labels={{ empty: undefined }}` is
  // allowed by the type and would otherwise overwrite the default with
  // `undefined`, rendering an Untitled empty state.
  const copy: Required<AdminStateLabels> = {
    loading: labels?.loading ?? ADMIN_STATE_DEFAULT_LABELS.loading,
    empty: labels?.empty ?? ADMIN_STATE_DEFAULT_LABELS.empty,
    error: labels?.error ?? ADMIN_STATE_DEFAULT_LABELS.error,
    unauthorized: labels?.unauthorized ?? ADMIN_STATE_DEFAULT_LABELS.unauthorized,
  };

  if (state === "loading") {
    return (
      <div
        data-slot="admin-state"
        data-state="loading"
        aria-busy="true"
        className={cn("flex flex-col gap-2", className)}
      >
        <Spinner label={copy.loading} hideLabel={false} />
        <Skeleton className="h-control-md w-full" />
        <Skeleton className="h-control-md w-11/12" />
        <Skeleton className="h-control-md w-10/12" />
      </div>
    );
  }

  if (state === "empty") {
    return (
      <EmptyState
        data-slot="admin-state"
        data-state="empty"
        className={className}
        title={copy.empty}
      />
    );
  }

  return (
    <div data-slot="admin-state" data-state={state} className={className}>
      <ErrorState
        title={state === "unauthorized" ? copy.unauthorized : copy.error}
        // The atom owns `role="alert"`; the requested state is what the route
        // asked for, so the marker above (not the atom) is the assertion target.
        className={state === "unauthorized" ? "border-border-subtle" : undefined}
        // A terminal state still needs a way out. `ErrorState` only renders a
        // control when given one, so the caller can supply a retry button or a
        // support link; without it the region is a dead end.
        action={action}
      />
    </div>
  );
}

/**
 * Convenience for a surface that must also expose the list of states it
 * supports to a test. Order is the §5.4 reading order.
 */
/**
 * Every terminal state the shell can render is a dead end without a way out:
 * an operator reading "something went wrong" or "you are not allowed" needs a
 * retry, a sign-in, or somewhere to go. `ErrorState` only renders a control
 * when it is given one, and forgetting to pass `action` is a silent failure —
 * the region simply renders the message. States that are inherently actionable
 * are listed here so a route that renders one without an action is caught by
 * `admin-contract.test.tsx` instead of by the operator.
 */
export const ADMIN_STATES_REQUIRING_ACTION: readonly SurfaceState[] = [
  "error",
  "unauthorized",
] as const;

export const ADMIN_SURFACE_STATES: readonly SurfaceState[] = [
  "ready",
  "loading",
  "empty",
  "error",
  "unauthorized",
] as const;

/** States a region can replace; useful for exhaustiveness checks in tests. */
export const ADMIN_NON_READY_STATES = NON_READY_STATES;
