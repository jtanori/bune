import React, { type ReactNode } from "react";
import { SurfaceStateBoundary, type SurfaceStateProps } from "./surface-state";

/**
 * Legal surface wrapper. Draft/integrity warnings and statutory identity are
 * deliberately composed outside this replaceable content region.
 */
export interface LegalTemplateProps extends SurfaceStateProps {
  children: ReactNode;
}

export function LegalTemplate(props: LegalTemplateProps) {
  return (
    <SurfaceStateBoundary {...props}>
      <section data-surface="legal">{props.children}</section>
    </SurfaceStateBoundary>
  );
}
