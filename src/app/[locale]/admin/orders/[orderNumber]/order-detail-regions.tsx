import * as React from "react";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Money } from "@/components/ui/money";
import { TableCell, TableRow } from "@/components/ui/table";

/**
 * Order-detail regions extracted from the route (ISS-203 AC-07).
 *
 * These are presentational: the route resolves the order, formats money, and
 * owns the fulfill/cancel/assign actions. Addresses and payments arrive already
 * shaped for display, so nothing here touches a customer row or a provider
 * payload.
 */

export interface OrderAddressView {
  fullName: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export function OrderAddressBlock({
  label,
  address,
  empty,
}: {
  label: string;
  address: OrderAddressView | undefined;
  empty: string;
}) {
  return (
    <div>
      <p className="text-2xs font-semibold uppercase tracking-wide text-fg-muted">{label}</p>
      {address ? (
        <address className="mt-1 text-xs not-italic leading-relaxed text-fg-default">
          {address.fullName}
          <br />
          {address.line1}
          {address.line2 ? (
            <>
              <br />
              {address.line2}
            </>
          ) : null}
          <br />
          {address.city}, {address.state} {address.postalCode}
          <br />
          {address.country}
        </address>
      ) : (
        <p className="mt-1 text-xs text-fg-subtle">{empty}</p>
      )}
    </div>
  );
}

export interface OrderPaymentView {
  id: string;
  provider: string;
  status: string;
  amountInCents: number;
}

export function OrderPaymentsList({
  payments,
  currency,
  locale,
  emptyLabel,
}: {
  payments: readonly OrderPaymentView[];
  currency: string;
  locale: string;
  emptyLabel: string;
}) {
  if (payments.length === 0) {
    return <p className="text-xs text-fg-muted">{emptyLabel}</p>;
  }
  return (
    <ul className="flex flex-col gap-2 text-sm">
      {payments.map((payment) => (
        <li
          key={payment.id}
          className="flex items-center justify-between border-b-control border-border-subtle pb-2 last:border-0"
        >
          <span className="font-medium text-fg-default">{payment.provider}</span>
          <AdminStatusBadge status={payment.status} />
          <Money amountInCents={payment.amountInCents} currency={currency} locale={locale} />
        </li>
      ))}
    </ul>
  );
}

export interface OrderBookingView {
  id: string;
  bookingNumber: string;
  status: string;
  scheduledStartAt: Date;
  durationMinutes: number;
  meetingUrl: string | null;
}

export function OrderBookingsList({
  bookings,
  locale,
  emptyLabel,
  meetingLinkLabel,
}: {
  bookings: readonly OrderBookingView[];
  locale: string;
  emptyLabel: string;
  meetingLinkLabel: string;
}) {
  if (bookings.length === 0) {
    return <p className="text-xs text-fg-muted">{emptyLabel}</p>;
  }
  return (
    <ul className="flex flex-col gap-2 text-sm" data-testid="linked-bookings">
      {bookings.map((booking) => (
        <li key={booking.id} className="rounded-control border-control border-border-subtle p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-medium text-fg-default">
              {booking.bookingNumber}
            </span>
            <AdminStatusBadge status={booking.status} />
          </div>
          <p className="mt-1 text-xs text-fg-muted">
            {new Date(booking.scheduledStartAt).toLocaleString(locale)} — {booking.durationMinutes}{" "}
            min
          </p>
          {booking.meetingUrl ? (
            <a
              href={booking.meetingUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block text-xs font-semibold text-fg-link underline-offset-2 hover:text-fg-link-hover hover:underline"
            >
              {meetingLinkLabel} ↗
            </a>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

export interface OrderLineRow {
  id: string;
  productTitle: string;
  variantName: string | null;
  sku: string | null;
  unitPriceInCents: number;
  quantity: number;
  totalPriceInCents: number;
  optionsSnapshot: ReadonlyArray<{
    optionId: string;
    optionName: string;
    valueLabel?: string | null;
    text?: string | null;
    priceDeltaInCents: number;
  }>;
}

/** Totals footer for the line-items table; the route passes formatted values. */
export function OrderTotalsFooter({
  rows,
  totalLabel,
  total,
}: {
  rows: ReadonlyArray<{ label: string; value: string }>;
  totalLabel: string;
  total: string;
}) {
  return (
    <dl className="ml-auto grid w-full max-w-xs grid-cols-2 gap-x-6 gap-y-1 text-sm">
      {rows.map((row) => (
        <div key={row.label} className="col-span-2 flex items-center justify-between gap-4">
          <dt className="text-fg-muted">{row.label}</dt>
          <dd className="tabular-nums text-fg-default">{row.value}</dd>
        </div>
      ))}
      <div className="col-span-2 flex items-center justify-between gap-4 border-t-control border-border-subtle pt-1 font-semibold">
        <dt className="text-fg-default">{totalLabel}</dt>
        <dd className="tabular-nums text-fg-default" data-testid="order-total">
          {total}
        </dd>
      </div>
    </dl>
  );
}

/**
 * Line items (immutable snapshot incl. `options_snapshot` — ISS-115).
 *
 * `Money` renders each amount from integer minor units, so the route never
 * pre-formats a float and no row carries a raw decimal string.
 */
export function OrderLineItemsTable({
  rows,
  currency,
  locale,
  labels,
  footer,
}: {
  rows: readonly OrderLineRow[];
  currency: string;
  locale: string;
  labels: {
    caption: string;
    product: string;
    sku: string;
    unitPrice: string;
    qty: string;
    lineTotal: string;
  };
  footer?: React.ReactNode;
}) {
  return (
    <AdminDataTable
      caption={labels.caption}
      columns={[
        { id: "product", header: labels.product },
        { id: "sku", header: labels.sku },
        { id: "unitPrice", header: labels.unitPrice, align: "end" },
        { id: "qty", header: labels.qty, align: "end" },
        { id: "lineTotal", header: labels.lineTotal, align: "end" },
      ]}
      rows={rows}
      rowKey={(item) => item.id}
      emptyTitle={labels.caption}
      footer={footer}
      renderRow={(item) => (
        <TableRow className="align-top">
          <TableCell>
            <div className="font-medium text-fg-default">{item.productTitle}</div>
            <div className="text-xs text-fg-muted">{item.variantName}</div>
            {item.optionsSnapshot.length > 0 ? (
              <ul className="mt-1 flex flex-col gap-0.5" data-testid="options-snapshot">
                {item.optionsSnapshot.map((option, index) => (
                  <li key={`${option.optionId}-${index}`} className="text-2xs text-fg-muted">
                    {option.optionName}:{" "}
                    <span className="font-medium">{option.text ?? option.valueLabel ?? ""}</span>
                    {option.priceDeltaInCents > 0 ? (
                      <span className="text-fg-subtle">
                        {" "}
                        (+
                        <Money
                          amountInCents={option.priceDeltaInCents}
                          currency={currency}
                          locale={locale}
                        />
                        )
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
          </TableCell>
          <TableCell className="font-mono text-xs text-fg-muted">{item.sku}</TableCell>
          <TableCell className="text-end">
            <Money amountInCents={item.unitPriceInCents} currency={currency} locale={locale} />
          </TableCell>
          <TableCell className="text-end">{item.quantity}</TableCell>
          <TableCell className="text-end font-medium">
            <Money amountInCents={item.totalPriceInCents} currency={currency} locale={locale} />
          </TableCell>
        </TableRow>
      )}
    />
  );
}
