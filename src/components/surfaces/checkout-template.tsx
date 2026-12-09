import React, { type ReactNode } from "react";
import { SurfaceStateBoundary, type SurfaceStateProps } from "./surface-state";

/**
 * Presentation boundary for checkout. `checkoutForm` is the complete route-owned
 * form, including unchecked legal consent controls and the submit path.
 */
export interface CheckoutTemplateProps extends Omit<SurfaceStateProps, "children"> {
  checkoutForm: ReactNode;
  summary?: ReactNode;
  status?: ReactNode;
}

export function CheckoutTemplate({
  checkoutForm,
  summary,
  status,
  state = "ready",
  stateContent,
  errorLabelledBy,
}: CheckoutTemplateProps) {
  return (
    <SurfaceStateBoundary
      state={state}
      stateContent={stateContent}
      errorLabelledBy={errorLabelledBy}
      surface="checkout"
    >
      <section>
        {status ? <div data-region="checkout-status">{status}</div> : null}
        <div className="grid grid-cols-1 gap-section lg:grid-cols-12">
          <div
            className={`min-w-0 ${summary ? "lg:col-span-8" : "lg:col-span-12"}`}
            data-region="checkout-form"
          >
            {checkoutForm}
          </div>
          {summary ? (
            <aside className="min-w-0 lg:col-span-4" data-region="checkout-summary">
              {summary}
            </aside>
          ) : null}
        </div>
      </section>
    </SurfaceStateBoundary>
  );
}
