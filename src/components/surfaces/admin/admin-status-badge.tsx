import * as React from "react";
import { Badge, type BadgeTone } from "@/components/ui/badge";

/**
 * AdminStatusBadge — the admin status vocabulary over `Badge`.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.6 (admin list/detail status) and the
 * contributor guide's worked example: do **not** add a second pill; the admin
 * surface owns the *vocabulary*, `Badge` owns the rendering. This file only maps
 * domain status strings to a tone, so every admin list renders `fulfilled`,
 * `failed`, `no_show`, … consistently.
 *
 * Unknown statuses fall back to `neutral` rather than guessing a colour: an
 * unmapped status is a vocabulary gap to fix here, not a rendering error.
 */
export type AdminStatusTone = "neutral" | "info" | "success" | "warning" | "danger" | "brand";

/**
 * Order statuses, booking statuses, job statuses, and the contact-inbox
 * statuses share one map. Keys are the stored status strings; a route that
 * renders a different vocabulary passes an explicit `tone` instead.
 */
const STATUS_TONE: Record<string, AdminStatusTone> = {
  // Orders
  pending_payment: "warning",
  paid: "info",
  fulfilled: "success",
  cancelled: "neutral",
  refunded: "neutral",
  // Bookings / sessions
  pending: "warning",
  confirmed: "info",
  completed: "success",
  no_show: "danger",
  // Jobs
  processing: "info",
  failed: "danger",
  // Contact inbox
  open: "warning",
  read: "info",
  replied: "success",
  spam: "danger",
  // Accounts / products
  active: "success",
  inactive: "neutral",
  archived: "neutral",
};

export interface AdminStatusBadgeProps {
  status: string;
  /** Native tooltip text (e.g. a failure reason); never HTML. */
  title?: string;
  /** Visible label; defaults to the status itself for admin vocabularies. */
  label?: React.ReactNode;
  tone?: AdminStatusTone;
  size?: "sm" | "md";
  className?: string;
  "data-testid"?: string;
}

const toneMap: Record<AdminStatusTone, BadgeTone> = {
  neutral: "neutral",
  info: "info",
  success: "success",
  warning: "warning",
  danger: "danger",
  brand: "brand",
};

export function AdminStatusBadge({
  status,
  label,
  tone,
  size = "sm",
  className,
  title,
  "data-testid": testId,
}: AdminStatusBadgeProps) {
  const resolvedTone = tone ?? STATUS_TONE[status] ?? "neutral";
  return (
    <Badge
      tone={toneMap[resolvedTone]}
      size={size}
      data-slot="admin-status-badge"
      data-status={status}
      data-tone={resolvedTone}
      data-testid={testId}
      title={title}
      className={className}
    >
      {label ?? status.replace(/_/g, " ")}
    </Badge>
  );
}

/** Exported for tests and for a route that needs to pre-validate a status. */
export const ADMIN_STATUS_TONES = STATUS_TONE;
