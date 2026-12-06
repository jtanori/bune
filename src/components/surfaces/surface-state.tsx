import React, { type ReactNode } from "react";

/** State belongs to the route/screen contract, never to a theme preset. */
export type SurfaceState = "ready" | "loading" | "empty" | "error" | "unauthorized";

export interface SurfaceStateProps {
  state?: SurfaceState;
  /** State-specific content is authored by the route. */
  stateContent?: Partial<Record<SurfaceState, ReactNode>>;
  children: ReactNode;
}

/**
 * Shared state boundary. The route chooses the state and supplies its content;
 * this component only selects the region and exposes loading semantics.
 */
export function SurfaceStateBoundary({
  state = "ready",
  stateContent,
  children,
}: SurfaceStateProps) {
  const content = stateContent?.[state] ?? children;

  return (
    <div
      data-surface-state={state}
      aria-busy={state === "loading" ? true : undefined}
      role={state === "error" ? "region" : undefined}
      aria-label={state === "error" ? "Content error" : undefined}
    >
      {content}
    </div>
  );
}
