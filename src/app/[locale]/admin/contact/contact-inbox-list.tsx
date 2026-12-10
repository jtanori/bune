import Link from "next/link";
import type { getTranslations } from "next-intl/server";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { updateContactStatusAction } from "@/app/actions/contact";
import type { ContactMessageSummary } from "@/modules/contact/service";
import { ContactDeliveryStatus } from "./contact-delivery-status";
import { ContactRecoveryActions } from "./contact-recovery-actions";
import { contactStatusLabel, contactTransitions } from "./contact-inbox-labels";

/** Inbox rows, extracted to keep the route under the page-size budget. */
export function ContactInboxList({
  locale,
  messages,
  t,
}: {
  locale: string;
  messages: ContactMessageSummary[];
  t: Awaited<ReturnType<typeof getTranslations>>;
}) {
  const statusLabel = (status: string) => contactStatusLabel(status, t);
  const transitionsFor = (status: string) => contactTransitions(status, t);

  return (
    <ul className="space-y-4">
      {messages.map((message) => (
        <li key={message.id} data-testid={`contact-row-${message.id}`}>
          <AdminFormSection>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Checkbox
                  form="contact-bulk-form"
                  name="ids"
                  value={message.id}
                  aria-label={`${t("contactSelectMessage")}: ${message.subject ?? message.email}`}
                  className="mt-1"
                />
                <div>
                <p className="text-sm font-semibold text-fg-default">
                  <Link
                    href={`/${locale}/admin/contact/${message.id}`}
                    className="underline-offset-2 hover:underline"
                  >
                    {message.subject || t("contactDetail")}
                  </Link>
                  {message.orderNumber ? ` · ${message.orderNumber}` : ""}
                </p>
                <p className="mt-1 text-xs text-fg-muted">
                  {message.name} ·{" "}
                  <a href={`mailto:${message.email}`} className="underline">
                    {message.email}
                  </a>{" "}
                  · {new Date(message.createdAt).toISOString().slice(0, 16).replace("T", " ")} UTC
                </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <AdminStatusBadge status={message.status} label={statusLabel(message.status)} />
                <ContactDeliveryStatus
                  status={message.notificationStatus}
                  attemptId={message.notificationAttemptId}
                  acknowledgmentStatus={message.acknowledgmentStatus}
                  legacyAcknowledgment={!message.consentVersion && !message.privacyAcceptedAt}
                  t={t}
                />
              </div>
            </div>

            <p
              data-testid={`contact-body-${message.id}`}
              className="whitespace-pre-wrap rounded-control bg-surface-sunken p-3 text-sm text-fg-default"
            >
              {message.body}
            </p>

            <div className="flex flex-wrap gap-2">
              <ContactRecoveryActions
                locale={locale}
                id={message.id}
                failed={
                  message.notificationStatus === "failed" &&
                  !message.notificationAttemptId &&
                  !message.acknowledgmentAttemptId
                }
                labels={{
                  retry: t("contactRetry"),
                  delete: t("contactDelete"),
                  confirm: t("contactDeleteConfirm"),
                  confirmButton: t("contactDeleteConfirmButton"),
                }}
              />
              {transitionsFor(message.status).map((transition) => (
                <form key={transition.value} action={updateContactStatusAction}>
                  <NativeHiddenInput name="locale" value={locale} />
                  <NativeHiddenInput name="id" value={message.id} />
                  <NativeHiddenInput name="status" value={transition.value} />
                  <Button
                    type="submit"
                    variant="outline"
                    size="sm"
                    data-testid={`contact-transition-${transition.value}-${message.id}`}
                  >
                    {transition.label}
                  </Button>
                </form>
              ))}
            </div>
          </AdminFormSection>
        </li>
      ))}
    </ul>
  );
}
