import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter } from "../_pagination";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  CONTACT_STATUSES,
  countContactMessages,
  listAssignableStaff,
  listContactMessages,
  listContactTags,
  type ContactStatus,
} from "@/modules/contact/service";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { ContactInboxList } from "./contact-inbox-list";
import { ContactBulkActions } from "./contact-bulk-actions";
import { ContactInboxToolbar } from "./contact-inbox-toolbar";
import { ContactInboxEmpty } from "./contact-inbox-empty";
import { contactErrorMessage, contactResultMessage } from "./contact-inbox-labels";
import { Alert } from "@/components/ui/alert";

export const dynamic = "force-dynamic";

interface AdminContactPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    page?: string;
    status?: string;
    q?: string;
    assignee?: string;
    tag?: string;
    sort?: string;
    from?: string;
    to?: string;
    updated?: string;
    error?: string;
    retried?: string;
    deleted?: string;
    count?: string;
    skipped?: string;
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
  const tCommon = await getTranslations({ locale, namespace: "common" });

  const isStatusFilter = (value: string | undefined): value is ContactStatus =>
    !!value && (CONTACT_STATUSES as readonly string[]).includes(value);
  const filter = (
    statusParam === "all" ? "all" : isStatusFilter(statusParam) ? statusParam : "open"
  ) as ContactStatus | "all";

  const sort = query.sort === "oldest" ? ("oldest" as const) : ("newest" as const);
  const listOptions = {
    status: filter,
    q: query.q,
    assignedTo: query.assignee || undefined,
    tag: query.tag || undefined,
    from: query.from,
    to: query.to,
    sort,
  };

  const [result, totals, staff, tags] = await Promise.all([
    listContactMessages({ ...listOptions, limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE }),
    countContactMessages(),
    listAssignableStaff(),
    listContactTags(),
  ]);

  const messages = result.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/contact`,
    { ...query, status: filter },
    page,
    result.length > PAGE_SIZE,
  );

  const errorMessage = contactErrorMessage(error, t);
  const exportParams = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...query, status: filter })) {
    if (typeof value === "string" && value && !["updated", "error", "retried", "deleted"].includes(name)) {
      exportParams.set(name, value);
    }
  }
  const exportHref = `/${locale}/admin/contact/export?${exportParams.toString()}`;

  return (
    <AdminTemplate
      title={t("contact")}
      description={t("contactSubtitle")}
      data-testid="admin-contact"
      toolbar={
        <ContactInboxToolbar
          locale={locale}
          filter={filter}
          totals={totals}
          staff={staff}
          tags={tags}
          query={query}
          sort={sort}
          t={t}
          tCommon={tCommon}
        />
      }
    >
      <p className="text-sm">
        <Link href={exportHref} className="underline underline-offset-2">
          {t("contactExportCsv")}
        </Link>
      </p>

      {updated === "bulk" ? (
        <Alert tone="success" data-testid="contact-updated">
          {t("contactBulkUpdated", {
            count: Number(query.count ?? 0),
            skipped: Number(query.skipped ?? 0),
          })}
        </Alert>
      ) : updated ? (
        <Alert tone="success" data-testid="contact-updated">
          {t("contactUpdated")}
        </Alert>
      ) : null}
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

      {messages.length > 0 && (
        <ContactBulkActions
          locale={locale}
          returnTo={exportHref.replace("/export", "")}
          labels={{
            label: t("contactBulkLabel"),
            read: t("contactBulkRead"),
            spam: t("contactBulkSpam"),
            open: t("contactBulkOpen"),
            delete: t("contactBulkDelete"),
            apply: t("contactBulkApply"),
            confirmDelete: t("contactBulkConfirmDelete"),
          }}
        />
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
        <ContactInboxList locale={locale} messages={messages} t={t} />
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
