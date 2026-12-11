import type { ReactNode } from "react";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { TableCell, TableRow } from "@/components/ui/table";
import { CopyLinkButton } from "./copy-link-button";
import { BookingMutationForm, type BookingMutationAction } from "./booking-mutation-form";

/**
 * Sessions table extracted from the route (ISS-203 AC-07).
 *
 * The route keeps authorization, the filtered query, and the two actions; this
 * component receives the rows and the action references and renders one
 * predictable table. Operational fields only — no monetary columns, so the
 * collaborator-facing rule cannot leak in here.
 */

export const SESSION_STATUSES = [
  "pending",
  "confirmed",
  "completed",
  "no_show",
  "cancelled",
] as const;

export interface SessionTableRow {
  booking: {
    id: string;
    bookingNumber: string;
    customerName: string | null;
    customerEmail: string | null;
    scheduledStartAt: Date;
    durationMinutes: number;
    status: string;
    collaboratorId: string;
    meetingUrl: string | null;
    voiceOnlyUrl: string | null;
  };
  collaboratorEmail: string | null;
}

export interface SessionsTableLabels {
  caption: string;
  bookingNumber: string;
  customer: string;
  start: string;
  duration: string;
  status: string;
  assignTo: string;
  meetingLinks: string;
  updateStatus: string;
  collaborator: string;
  unassigned: string;
  assign: string;
  meetingLink: string;
  voiceOnlyLink: string;
  copyAction: string;
  copied: string;
  updateStatusButton: string;
  empty: string;
  bookingConflict: string;
  mutationFailed: string;
}

export function SessionsTable({
  rows,
  footer,
  locale,
  collaborators,
  labels,
  assignAction,
  updateStatusAction,
}: {
  rows: readonly SessionTableRow[];
  footer?: ReactNode;
  locale: string;
  collaborators: ReadonlyArray<{ id: string; email: string }>;
  labels: SessionsTableLabels;
  assignAction: BookingMutationAction;
  updateStatusAction: BookingMutationAction;
}) {
  return (
    <AdminDataTable
      caption={labels.caption}
      columns={[
        { id: "bookingNumber", header: labels.bookingNumber },
        { id: "customer", header: labels.customer },
        { id: "start", header: labels.start },
        { id: "duration", header: labels.duration, align: "end" },
        { id: "status", header: labels.status },
        { id: "assignTo", header: labels.assignTo },
        { id: "meetingLinks", header: labels.meetingLinks },
        { id: "updateStatus", header: labels.updateStatus },
      ]}
      rows={rows}
      footer={footer}
      rowKey={({ booking }) => booking.id}
      emptyTitle={labels.empty}
      renderRow={({ booking, collaboratorEmail }) => {
        const assigneeInList = collaborators.some((c) => c.id === booking.collaboratorId);
        return (
          <TableRow className="align-top">
            <TableCell className="font-mono text-xs font-medium">{booking.bookingNumber}</TableCell>
            <TableCell className="text-xs text-fg-muted">
              {booking.customerName ?? "—"}
              {booking.customerEmail ? (
                <div className="text-fg-subtle">{booking.customerEmail}</div>
              ) : null}
            </TableCell>
            <TableCell className="text-xs text-fg-muted">
              {new Date(booking.scheduledStartAt).toLocaleString(locale)}
            </TableCell>
            <TableCell className="text-end text-xs text-fg-muted">
              {booking.durationMinutes} min
            </TableCell>
            <TableCell>
              <AdminStatusBadge status={booking.status} />
            </TableCell>
            <TableCell>
              <BookingMutationForm
                action={assignAction}
                className="flex flex-col items-start gap-1"
                conflictLabel={labels.bookingConflict}
                failureLabel={labels.mutationFailed}
              >
                <input type="hidden" name="bookingId" value={booking.id} />
                <Select
                  name="collaboratorId"
                  size="sm"
                  defaultValue={booking.collaboratorId}
                  aria-label={labels.collaborator}
                  className="w-max max-w-40"
                >
                  {!assigneeInList && (
                    <option value={booking.collaboratorId}>
                      {collaboratorEmail ?? labels.unassigned}
                    </option>
                  )}
                  {collaborators.map((collaborator) => (
                    <option key={collaborator.id} value={collaborator.id}>
                      {collaborator.email}
                    </option>
                  ))}
                </Select>
                <Button type="submit" variant="primary" size="sm">
                  {labels.assign}
                </Button>
              </BookingMutationForm>
            </TableCell>
            <TableCell>
              <div className="flex flex-col gap-1">
                {booking.meetingUrl ? (
                  <CopyLinkButton
                    url={booking.meetingUrl}
                    label={labels.meetingLink}
                    copyLabel={labels.copyAction}
                    copiedLabel={labels.copied}
                    testId={`copy-meeting-${booking.id}`}
                  />
                ) : null}
                {booking.voiceOnlyUrl ? (
                  <CopyLinkButton
                    url={booking.voiceOnlyUrl}
                    label={labels.voiceOnlyLink}
                    copyLabel={labels.copyAction}
                    copiedLabel={labels.copied}
                    testId={`copy-voice-${booking.id}`}
                  />
                ) : null}
                {!booking.meetingUrl && !booking.voiceOnlyUrl ? (
                  <span className="text-xs text-fg-subtle">—</span>
                ) : null}
              </div>
            </TableCell>
            <TableCell>
              <BookingMutationForm
                action={updateStatusAction}
                className="flex flex-col items-start gap-1"
                conflictLabel={labels.bookingConflict}
                failureLabel={labels.mutationFailed}
              >
                <input type="hidden" name="bookingId" value={booking.id} />
                <Select
                  name="status"
                  size="sm"
                  defaultValue={booking.status}
                  aria-label={labels.status}
                  className="w-max"
                >
                  {SESSION_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </Select>
                <Button type="submit" variant="outline" size="sm">
                  {labels.updateStatusButton}
                </Button>
              </BookingMutationForm>
            </TableCell>
          </TableRow>
        );
      }}
    />
  );
}
