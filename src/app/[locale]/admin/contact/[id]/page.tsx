import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { NativeHiddenInput } from "@/components/ui/hidden-input";
import { updateContactStatusAction } from "@/app/actions/contact";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  getContactMessageDetail,
  listAssignableStaff,
} from "@/modules/contact/service";
import { ContactDeliveryStatus } from "../contact-delivery-status";
import { ContactRecoveryActions } from "../contact-recovery-actions";
import {
  contactErrorMessage,
  contactStatusLabel,
  contactTransitions,
} from "../contact-inbox-labels";
import { ContactDetailForms } from "./contact-detail-forms";
import { ContactThread } from "./contact-thread";

export const dynamic = "force-dynamic";

interface ContactDetailPageProps {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<{ updated?: string; error?: string }>;
}

function updatedMessage(updated: string | undefined, t: (key: string) => string): string | null {
  switch (updated) {
    case "reply":
      return t("contactReplySent");
    case "note":
      return t("contactNoteAdded");
    case "assignment":
      return t("contactAssignmentUpdated");
    case "tags":
      return t("contactTagsUpdated");
    default:
      return null;
  }
}

function statusLabel(status: string, t: (key: string) => string) {
  return contactStatusLabel(status, t);
}

export default async function ContactDetailPage({ params, searchParams }: ContactDetailPageProps) {
  const { locale, id } = await params;
  const query = await searchParams;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "contact:manage")) {
    redirect(`/${locale}/admin`);
  }

  const [detail, staff] = await Promise.all([getContactMessageDetail(id), listAssignableStaff()]);
  if (!detail) notFound();

  const t = await getTranslations({ locale, namespace: "Admin" });
  const updated = updatedMessage(query.updated, t);
  const errorMessage = contactErrorMessage(query.error, t);
  const assignee = staff.find((member) => member.id === detail.assignedToUserId);

  return (
    <AdminTemplate
      title={`${t("contactDetail")}: ${detail.subject ?? detail.email}`}
      description={`${detail.name} · ${detail.email} · ${detail.createdAt.toLocaleString(locale)}`}
      data-testid="admin-contact-detail"
      breadcrumbs={[
        { label: t("contact"), href: `/${locale}/admin/contact` },
        { label: detail.subject ?? detail.email },
      ]}
    >
      {updated && (
        <Alert tone="success" data-testid="contact-detail-updated">
          {updated}
        </Alert>
      )}
      {errorMessage && (
        <Alert tone="danger" live="assertive" data-testid="contact-detail-error">
          {errorMessage}
        </Alert>
      )}

      <AdminFormSection title={t("contactDetail")}>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <dt className="text-xs text-fg-muted">{t("status")}</dt>
            <dd className="mt-1">
              <AdminStatusBadge
                status={detail.status}
                label={statusLabel(detail.status, t)}
              />
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">{t("contactAssignee")}</dt>
            <dd className="mt-1 text-fg-default">{assignee?.email ?? t("contactUnassigned")}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">{t("contactFirstRepliedAt")}</dt>
            <dd className="mt-1 text-fg-default">
              {detail.firstRepliedAt ? detail.firstRepliedAt.toLocaleString(locale) : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">{t("contactConsentVersion")}</dt>
            <dd className="mt-1 text-fg-default">{detail.consentVersion ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">{t("orderNumber")}</dt>
            <dd className="mt-1 text-fg-default">{detail.orderNumber ?? "—"}</dd>
          </div>
          <div>
            <dt className="text-xs text-fg-muted">{t("contactNotificationStatus")}</dt>
            <dd className="mt-1">
              <ContactDeliveryStatus
                status={detail.notificationStatus}
                attemptId={detail.notificationAttemptId}
                acknowledgmentStatus={detail.acknowledgmentStatus}
                legacyAcknowledgment={!detail.consentVersion && !detail.privacyAcceptedAt}
                t={t}
              />
            </dd>
          </div>
        </dl>

        <p
          data-testid="contact-detail-body"
          className="whitespace-pre-wrap rounded-control bg-surface-sunken p-3 text-sm text-fg-default"
        >
          {detail.body}
        </p>

        <div className="flex flex-wrap gap-2">
          <ContactRecoveryActions
            locale={locale}
            id={detail.id}
            failed={
              detail.notificationStatus === "failed" &&
              !detail.notificationAttemptId &&
              !detail.acknowledgmentAttemptId
            }
            labels={{
              retry: t("contactRetry"),
              delete: t("contactDelete"),
              confirm: t("contactDeleteConfirm"),
              confirmButton: t("contactDeleteConfirmButton"),
            }}
          />
          {contactTransitions(detail.status, t).map((transition) => (
            <form key={transition.value} action={updateContactStatusAction}>
              <NativeHiddenInput name="locale" value={locale} />
              <NativeHiddenInput name="id" value={detail.id} />
              <NativeHiddenInput name="status" value={transition.value} />
              <Button
                type="submit"
                variant="outline"
                size="sm"
                data-testid={`contact-detail-transition-${transition.value}`}
              >
                {transition.label}
              </Button>
            </form>
          ))}
        </div>
      </AdminFormSection>

      <AdminFormSection title={t("contactThread")}>
        <ContactThread locale={locale} replies={detail.replies} />
      </AdminFormSection>

      <ContactDetailForms
        locale={locale}
        id={detail.id}
        assignedToUserId={detail.assignedToUserId}
        tags={detail.tags}
        staff={staff}
      />
    </AdminTemplate>
  );
}
