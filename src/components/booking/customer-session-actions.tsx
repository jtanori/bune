"use client";

import React, { useState } from "react";
import { customerCancelBookingAction } from "@/app/actions/booking";

interface CustomerSessionActionsProps {
  bookingNumber: string;
  status: string;
  scheduledStartAt: string;
  meetingUrl?: string | null;
}

export function CustomerSessionActions({ bookingNumber, status, scheduledStartAt, meetingUrl }: CustomerSessionActionsProps) {
  const [cancelling, setCancelling] = useState(false);
  const [done, setDone] = useState(false);

  const start = new Date(scheduledStartAt);
  const canCancel = (status === "confirmed" || status === "pending") && start.getTime() - Date.now() > 24 * 60 * 60 * 1000;

  const handleCancel = async () => {
    if (!confirm("Are you sure you want to cancel this booking?")) return;
    setCancelling(true);
    const res = await customerCancelBookingAction(bookingNumber, "Cancelled by customer");
    if (res.success) {
      setDone(true);
    } else {
      alert(res.error || "Failed to cancel booking");
    }
    setCancelling(false);
  };

  if (done || status === "cancelled") {
    return <span className="text-xs text-status-error font-mono">Cancelled</span>;
  }

  return (
    <div className="flex items-center gap-3">
      {meetingUrl && status === "confirmed" && (
        <a
          href={meetingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center px-3 py-1.5 rounded-full bg-brand-primary text-brand-primary-fg text-xs font-medium hover:opacity-90"
        >
          Join Meeting
        </a>
      )}
      {canCancel && (
        <button
          type="button"
          disabled={cancelling}
          onClick={handleCancel}
          className="text-xs text-fg-muted hover:text-status-error underline disabled:opacity-50"
        >
          {cancelling ? "Cancelling..." : "Cancel"}
        </button>
      )}
    </div>
  );
}
