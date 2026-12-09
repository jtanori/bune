import React, { type ReactNode } from "react";

/** State belongs to the route/screen contract, never to a theme preset. */
export type SurfaceState = "ready" | "loading" | "empty" | "error" | "unauthorized";

export interface SurfaceStateProps {
  state?: SurfaceState;
  /** State-specific content is authored by the route. */
  stateContent?: Partial<Record<SurfaceState, ReactNode>>;
  children: ReactNode;
  /** Associates error-state regions with their localized heading. */
  errorLabelledBy?: string;
}

/**
 * Shared state boundary. The route chooses the state and supplies its content;
 * this component only selects the region and exposes loading semantics.
 */
export interface SurfaceStateBoundaryProps extends SurfaceStateProps {
  /** Stable machine-readable surface name, retained in every state. */
  surface?: string;
}

export function SurfaceStateBoundary({
  state = "ready",
  stateContent,
  children,
  errorLabelledBy,
  surface,
}: SurfaceStateBoundaryProps) {
  const hasStateContent = stateContent != null && Object.prototype.hasOwnProperty.call(stateContent, state);
  const content = hasStateContent ? stateContent[state] : children;

  return (
    <div
      data-surface={surface}
      data-surface-state={state}
      aria-busy={state === "loading" ? true : undefined}
      role={state === "error" && errorLabelledBy ? "region" : undefined}
      aria-labelledby={state === "error" ? errorLabelledBy : undefined}
    >
      {content}
    </div>
  );
}
