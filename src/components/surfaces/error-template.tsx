import React, { useId, type ReactNode } from "react";
import { SurfaceStateBoundary } from "./surface-state";

export interface ErrorTemplateProps {
  title: string;
  description?: string;
  children?: ReactNode;
  actions?: ReactNode;
}

export function ErrorTemplate({ title, description, children, actions }: ErrorTemplateProps) {
  const titleId = useId();

  return (
    <SurfaceStateBoundary state="error" errorLabelledBy={titleId} surface="error">
      <section
        className="mx-auto flex min-h-64 w-full max-w-dialog-md flex-col items-center justify-center px-page-x py-page-y text-center"
      >
        <h1 id={titleId} className="font-display text-3xl font-semibold tracking-heading text-fg-default">
          {title}
        </h1>
        {description ? (
          <p className="mt-stack max-w-prose text-sm leading-relaxed text-fg-muted">{description}</p>
        ) : null}
        {children ? <div className="mt-stack">{children}</div> : null}
        {actions ? (
          <div className="mt-stack flex flex-wrap items-center justify-center gap-inline">{actions}</div>
        ) : null}
      </section>
    </SurfaceStateBoundary>
  );
}
