import * as React from "react";
import Link from "next/link";
import { AdminEmptyState } from "@/components/surfaces/admin/admin-empty-state";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from "@/components/ui/table";
import { Money } from "@/components/ui/money";
import { AccountDeletionPanel, type AccountDeletionPanelProps } from "./account-deletion-panel";
import { AccountEmailPanel, type AccountEmailPanelProps } from "./account-email-panel";

/**
 * Account page regions (ISS-203, DESIGN-SYSTEM-SPEC.md §5.3 `Account`).
 *
 * These are the `sessions`, `orders`, `deliverables`, and `security` regions of
 * the account surface, extracted so `account/page.tsx` stays a route (data +
 * composition) and under the 250-line surface limit (AC-07).
 *
 * Every component here is caller-fed: the route maps rows to display props,
 * formats money with the `Money` atom, and supplies the server actions. Nothing
 * in this file reads the session or queries the database.
 */

/** A booking row, already reduced to display fields. */
export interface AccountSessionRow {
  id: string;
  bookingNumber: string;
  scheduledStartAt: Date;
  durationMinutes: number;
  status: string;
  meetingUrl: string | null;
  voiceOnlyUrl: string | null;
}

export function AccountSessionList({
  rows,
  title,
  emptyLabel,
  emptyHint,
  joinVideoLabel,
  joinVoiceLabel,
}: {
  rows: readonly AccountSessionRow[];
  title: string;
  emptyLabel: string;
  /** One line explaining when content will appear (state 7). */
  emptyHint: string;
  joinVideoLabel: string;
  joinVoiceLabel: string;
}) {
  return (
    <AdminFormSection title={title} data-testid="account-sessions">
      {rows.length === 0 ? (
        // State 7 — nothing here yet. A muted sentence reads as a loading
        // leftover; the shared empty region explains what will appear and when.
        <AccountEmptyRegion
          title={emptyLabel}
          description={emptyHint}
          testId="account-sessions-empty"
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((booking) => (
            <li
              key={booking.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-control border-control border-border-subtle p-card"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <p className="font-mono text-sm font-semibold text-fg-default">
                  {booking.bookingNumber}
                </p>
                <p className="text-xs text-fg-muted">
                  {new Date(booking.scheduledStartAt).toUTCString()} ({booking.durationMinutes} min)
                </p>
                <span className="self-start capitalize">
                  <AdminStatusBadge status={booking.status} />
                </span>
              </div>
              {booking.meetingUrl || booking.voiceOnlyUrl ? (
                <div className="flex flex-wrap items-center gap-inline">
                  {booking.meetingUrl ? (
                    <Button asChild variant="primary" size="sm">
                      <a href={booking.meetingUrl} target="_blank" rel="noreferrer">
                        {joinVideoLabel}
                      </a>
                    </Button>
                  ) : null}
                  {booking.voiceOnlyUrl ? (
                    <Button asChild variant="outline" size="sm">
                      <a href={booking.voiceOnlyUrl} target="_blank" rel="noreferrer">
                        {joinVoiceLabel}
                      </a>
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </AdminFormSection>
  );
}

/** An order row, already reduced to display fields. */
export interface AccountOrderRow {
  id: string;
  orderNumber: string;
  status: string;
  totalInCents: number;
  currency: string;
  href: string;
}

export function AccountOrderList({
  rows,
  title,
  emptyLabel,
  emptyHint,
  viewLabel,
  caption,
  locale,
}: {
  rows: readonly AccountOrderRow[];
  title: string;
  emptyLabel: string;
  /** One line explaining when content will appear (state 7). */
  emptyHint: string;
  viewLabel: string;
  caption: string;
  locale: string;
}) {
  return (
    <AdminFormSection title={title} data-testid="account-orders" flush>
      {rows.length === 0 ? (
        // State 7 — order history with no orders. Keeps the section heading and
        // says what will land here, instead of an orphaned muted line.
        <div className="p-card" data-testid="account-orders-empty">
          <AdminEmptyState title={emptyLabel} description={emptyHint} />
        </div>
      ) : (
        <Table caption={caption} className="text-sm">
          <TableHead>
            <TableRow>
              <TableHeaderCell>{title}</TableHeaderCell>
              <TableHeaderCell className="text-right">{viewLabel}</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((order) => (
              <TableRow key={order.id}>
                <TableCell>
                  <span className="block font-mono text-sm font-semibold text-fg-default">
                    {order.orderNumber}
                  </span>
                  <span className="text-xs capitalize text-fg-muted">{order.status}</span>
                </TableCell>
                <TableCell className="text-right">
                  <span className="flex flex-wrap items-center justify-end gap-inline">
                    <Money
                      amountInCents={order.totalInCents}
                      currency={order.currency}
                      locale={locale}
                      className="text-sm font-semibold"
                    />
                    <Button asChild variant="primary" size="sm">
                      <Link href={order.href}>{viewLabel}</Link>
                    </Button>
                  </span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </AdminFormSection>
  );
}

/** A deliverable row: title, content type, deterministic-fallback label, action. */
export interface AccountDeliverableRow {
  id: string;
  title: string | null;
  contentType: string | null;
  isFallback: boolean;
}

export function AccountDeliverableList({
  rows,
  title,
  emptyLabel,
  emptyHint,
  fallbackLabel,
  renderAction,
}: {
  rows: readonly AccountDeliverableRow[];
  title: string;
  emptyLabel: string;
  /** One line explaining when content will appear (state 8). */
  emptyHint: string;
  fallbackLabel: string;
  /** The route supplies the client download control (it owns the action). */
  renderAction: (row: AccountDeliverableRow) => React.ReactNode;
}) {
  return (
    <AdminFormSection title={title} data-testid="account-deliverables">
      {rows.length === 0 ? (
        // State 8 — the "no files" region: no deliverables have been generated
        // for this customer yet, which is different from a generation failure.
        <AccountEmptyRegion
          title={emptyLabel}
          description={emptyHint}
          testId="account-deliverables-empty"
        />
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-control border-control border-border-subtle p-card"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <p className="font-semibold text-fg-default">{item.title}</p>
                <p className="text-xs text-fg-muted">{item.contentType}</p>
                {/* ISS-157: deterministic fallback output is labelled, never disguised. */}
                {item.isFallback ? (
                  <span className="self-start" data-testid={`fallback-badge-${item.id}`}>
                    <Badge tone="warning" size="sm">
                      {fallbackLabel}
                    </Badge>
                  </span>
                ) : null}
              </div>
              {renderAction(item)}
            </li>
          ))}
        </ul>
      )}
    </AdminFormSection>
  );
}

export function AccountSecurityPanel({
  passwordTitle,
  passwordLabel,
  passwordButton,
  passwordAction,
  mfaTitle,
  statusLabel,
  mfaEnabled,
  enabledLabel,
  disabledLabel,
  mfaSecret,
  secretLabel,
  enableLabel,
  disableLabel,
  mfaAction,
  mfaActionValue,
  dataTitle,
  dataDescription,
  dataButton,
  dataHref,
  email,
  deletion,
}: {
  passwordTitle: string;
  passwordLabel: string;
  passwordButton: string;
  passwordAction: (formData: FormData) => void | Promise<void>;
  mfaTitle: string;
  statusLabel: string;
  mfaEnabled: boolean;
  enabledLabel: string;
  disabledLabel: string;
  /** The route decides whether a secret may be rendered at all. */
  mfaSecret?: string | null;
  secretLabel: string;
  enableLabel: string;
  disableLabel: string;
  mfaAction: (formData: FormData) => void | Promise<void>;
  mfaActionValue: "enable" | "disable";
  dataTitle: string;
  dataDescription: string;
  dataButton: string;
  dataHref: string;
  email: AccountEmailPanelProps;
  deletion: AccountDeletionPanelProps;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2" data-testid="account-security">
      <AdminFormSection title={passwordTitle}>
        <form action={passwordAction} className="flex flex-col gap-3">
          <Field label={passwordLabel} required>
            <Input
              type="password"
              name="newPassword"
              minLength={8}
              required
              autoComplete="new-password"
            />
          </Field>
          <div>
            <Button type="submit" variant="primary" size="sm">
              {passwordButton}
            </Button>
          </div>
        </form>
      </AdminFormSection>

      <AdminFormSection title={mfaTitle}>
        <p className="flex items-center gap-2 text-sm text-fg-default">
          <span className="text-fg-muted">{statusLabel}</span>
          <Badge tone={mfaEnabled ? "success" : "neutral"} size="sm">
            {mfaEnabled ? enabledLabel : disabledLabel}
          </Badge>
        </p>
        {mfaEnabled && mfaSecret ? (
          <Alert tone="neutral" live="off" data-slot="account-mfa-secret">
            <span className="text-xs text-fg-muted">{secretLabel}: </span>
            <span className="font-mono text-xs text-fg-default">{mfaSecret}</span>
          </Alert>
        ) : null}
        <form action={mfaAction}>
          <input type="hidden" name="mfaAction" value={mfaActionValue} />
          <Button type="submit" variant={mfaEnabled ? "outline" : "primary"} size="sm">
            {mfaEnabled ? disableLabel : enableLabel}
          </Button>
        </form>
      </AdminFormSection>

      <AdminFormSection title={dataTitle}>
        <p className="text-sm text-fg-muted">{dataDescription}</p>
        <div>
          <Button asChild variant="outline" size="sm">
            <a href={dataHref} download data-testid="account-export">
              {dataButton}
            </a>
          </Button>
        </div>
      </AdminFormSection>

      <AccountEmailPanel {...email} />
      <AccountDeletionPanel {...deletion} />
    </div>
  );
}

/** Shared "nothing here yet" block so every empty account region reads alike. */
export function AccountEmptyRegion({
  title,
  description,
  testId,
}: {
  title: string;
  description?: string;
  testId?: string;
}) {
  return <AdminEmptyState title={title} description={description} data-testid={testId} />;
}
