import React, { type ReactNode } from "react";
import { SurfaceStateBoundary, type SurfaceStateProps } from "./surface-state";

/**
 * Storefront page content surface. Global navigation, legal identity, consent,
 * and cart overlays remain in the locale layout so portal routes do not inherit
 * storefront chrome. Replaceable regions are wired through StoreSlot.
 */
export interface StorefrontTemplateProps extends SurfaceStateProps {
  children: ReactNode;
}

export function StorefrontTemplate(props: StorefrontTemplateProps) {
  return (
    <SurfaceStateBoundary {...props}>
      <section data-surface="storefront">{props.children}</section>
    </SurfaceStateBoundary>
  );
}
