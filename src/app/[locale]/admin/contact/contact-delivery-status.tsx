import type { getTranslations } from "next-intl/server";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";

type Translator = Awaited<ReturnType<typeof getTranslations>>;

export function ContactDeliveryStatus({
  status,
  attemptId,
  acknowledgmentStatus,
  legacyAcknowledgment = false,
  t,
}: {
  status: string;
  attemptId: string | null;
  acknowledgmentStatus: string;
  legacyAcknowledgment?: boolean;
  t: Translator;
}) {
  const labels = {
    pending: t("contactDeliveryPendingShort"),
    failed: t("contactNotificationFailed"),
    status: t("contactNotificationStatus"),
    acknowledgment: t("contactAcknowledgment"),
  };
  return (
    <>
      {attemptId || status === "pending" ? (
        <AdminStatusBadge status="delivery_pending" tone="warning" label={labels.pending} />
      ) : status === "failed" ? (
        <AdminStatusBadge
          status="notification_failed"
          tone="warning"
          label={labels.failed}
          data-testid="contact-notification-failed"
        />
      ) : (
        <span className="text-2xs text-fg-subtle">
          {labels.status}: {status}
        </span>
      )}
      {acknowledgmentStatus === "pending" && !legacyAcknowledgment && (
        <span className="text-2xs text-fg-subtle">
          {labels.acknowledgment}: {labels.pending}
        </span>
      )}
    </>
  );
}
