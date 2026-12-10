import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter } from "../_pagination";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  CONTACT_STATUSES,
  countContactMessages,
  listContactMessages,
  type ContactStatus,
} from "@/modules/contact/service";
import { updateContactStatusAction } from "@/app/actions/contact";
import { ContactRecoveryActions } from "./contact-recovery-actions";
import { ContactDeliveryStatus } from "./contact-delivery-status";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { ContactInboxEmpty } from "./contact-inbox-empty";
import {
  contactErrorMessage,
  contactResultMessage,
  contactStatusLabel,
  contactTransitions,
} from "./contact-inbox-labels";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

interface AdminContactPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    status?: string;
    updated?: string;
    error?: string;
    retried?: string;
    deleted?: string;
  }>;
}

/**
 * Contact inbox (ISS-167 AC4). Capability-gated with `contact:manage`; status
 * transitions go through `updateContactMessageStatus`, which enforces the state
 * machine and writes an audit row. Spam is filtered out of the default view so
 * a spam wave cannot bury real enquiries.
 */
async function AdminContactPage({ params, searchParams }: AdminContactPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const page = pageNumber(query.page);
  const { status: statusParam, updated, error, retried, deleted } = query;

  const t = await getTranslations({ locale, namespace: "Admin" });

  const isStatusFilter = (value: string | undefined): value is ContactStatus =>
    !!value && (CONTACT_STATUSES as readonly string[]).includes(value);
  const filter = (
    statusParam === "all" ? "all" : isStatusFilter(statusParam) ? statusParam : "open"
  ) as ContactStatus | "all";

  const [result, totals] = await Promise.all([
    listContactMessages({ status: filter, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE }),
    countContactMessages(),
  ]);

  const messages = result.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/contact`,
    { ...query, status: filter },
    page,
    result.length > PAGE_SIZE,
  );

  const statusLabel = (status: string) => contactStatusLabel(status, t);

  const errorMessage = contactErrorMessage(error, t);
  const transitionsFor = (status: string) => contactTransitions(status, t);

  return (
    <AdminTemplate
      title={t("contact")}
      description={t("contactSubtitle")}
      data-testid="admin-contact"
      toolbar={
        <AdminTabNav
          label={t("contact")}
          items={[
            {
              id: "open",
              label: `${t("contactStatusOpen")} (${totals.open})`,
              href: `/${locale}/admin/contact`,
              current: filter === "open",
              testId: "contact-filter-open",
            },
            ...CONTACT_STATUSES.filter((status): status is ContactStatus => status !== "open").map(
              (status) => ({
                id: status,
                label: `${statusLabel(status)} (${totals[status]})`,
                href: `/${locale}/admin/contact?status=${status}`,
                current: filter === status,
                testId: `contact-filter-${status}`,
              }),
            ),
            {
              id: "all",
              label: `${t("contactFilterAll")} (${totals.total})`,
              href: `/${locale}/admin/contact?status=all`,
              current: filter === "all",
              testId: "contact-filter-all",
            },
          ]}
        />
      }
    >
      {updated && (
        <Alert tone="success" data-testid="contact-updated">
          {t("contactUpdated")}
        </Alert>
      )}
      {(retried || deleted) && (
        <Alert
          tone={retried === "failed" || retried === "uncertain" ? "danger" : "success"}
          data-testid="contact-result"
        >
          {contactResultMessage(deleted, retried, t)}
        </Alert>
      )}
      {errorMessage && (
        <Alert tone="danger" live="assertive" data-testid="contact-error">
          {errorMessage}
        </Alert>
      )}

      {messages.length === 0 ? (
        <ContactInboxEmpty
          filter={filter}
          totals={totals}
          outOfRange={page > 1}
          allHref={`/${locale}/admin/contact?status=all`}
          labels={{
            firstRunTitle: t("contactEmpty"),
            pageEmptyTitle: t("inboxPageEmpty"),
            pageEmptyHint: t("inboxPageEmptyHint"),
            inboxZeroTitle: filter === "all" ? t("inboxZeroAll") : t("inboxZero"),
            inboxZeroHint: filter === "all" ? t("inboxZeroAllHint") : t("inboxZeroHint"),
            filteredTitle: t("contactEmpty"),
            filteredHint: t("inboxFilteredNoneHint"),
            viewAllLabel: t("viewAllMessages"),
          }}
        />
      ) : (
        <ul className="space-y-4">
          {messages.map((message) => (
            <li key={message.id} data-testid={`contact-row-${message.id}`}>
              <AdminFormSection>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-fg-default">
                      {message.subject || t("contactDetail")}
                      {message.orderNumber ? ` · ${message.orderNumber}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-fg-muted">
                      {message.name} ·{" "}
                      <a href={`mailto:${message.email}`} className="underline">
                        {message.email}
                      </a>{" "}
                      · {new Date(message.createdAt).toISOString().slice(0, 16).replace("T", " ")}{" "}
                      UTC
                    </p>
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
                      <input type="hidden" name="locale" value={locale} />
                      <input type="hidden" name="id" value={message.id} />
                      <input type="hidden" name="status" value={transition.value} />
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
      )}

      {footer}
      <p className="text-xs text-fg-subtle">{t("contactSpamNote")}</p>
    </AdminTemplate>
  );
}

const AuthorizedList = withListBoundary(AdminContactPage);

export default async function AuthorizedAdminContactPage(
  props: Parameters<typeof AdminContactPage>[0],
) {
  const { locale } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "contact:manage")) redirect(`/${locale}/admin`);
  return <AuthorizedList {...props} />;
}
