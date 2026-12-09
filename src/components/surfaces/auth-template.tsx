import React, { type ReactNode } from "react";
import { SurfaceStateBoundary, type SurfaceState, type SurfaceStateProps } from "./surface-state";

export interface AuthTemplateProps {
  locale: string;
  title: string;
  description?: string;
  /** Route-authored form; actions, validation, and redirects stay in the route. */
  children: ReactNode;
  footer?: ReactNode;
  state?: SurfaceState;
  stateContent?: SurfaceStateProps["stateContent"];
  errorLabelledBy?: SurfaceStateProps["errorLabelledBy"];
}

export function AuthTemplate({
  locale,
  title,
  description,
  children,
  footer,
  state = "ready",
  stateContent,
  errorLabelledBy,
}: AuthTemplateProps) {
  return (
    <SurfaceStateBoundary
      state={state}
      stateContent={stateContent}
      errorLabelledBy={errorLabelledBy}
      surface="auth"
    >
      <section
        className="mx-auto flex w-full max-w-dialog-sm flex-1 items-center px-page-x py-page-y"
        data-locale={locale}
      >
        <section className="w-full rounded-card border border-border-subtle bg-surface-card p-card-padding shadow-xs">
          <header className="mb-stack">
            <h1 className="font-display text-2xl font-semibold tracking-heading text-fg-default">{title}</h1>
            {description ? (
              <p className="mt-2 text-sm leading-relaxed text-fg-muted">{description}</p>
            ) : null}
          </header>
          {children}
          {footer ? (
            <footer className="mt-stack border-t border-border-subtle pt-stack">{footer}</footer>
          ) : null}
        </section>
      </section>
    </SurfaceStateBoundary>
  );
}
