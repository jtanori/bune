import React, { type ReactNode } from "react";

/** Booking availability is a replaceable slot; booking actions stay server-owned. */
export function PdpBooking({ children }: { children?: ReactNode }) {
  return children ? <section data-surface="pdp-booking">{children}</section> : null;
}
