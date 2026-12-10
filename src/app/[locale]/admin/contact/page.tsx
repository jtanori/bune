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
import { AdminFilterBar } from "@/components/surfaces/admin/admin-filter-bar";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { ContactInboxList } from "./contact-inbox-list";
import { ContactInboxEmpty } from "./contact-inbox-empty";
import { contactErrorMessage, contactResultMessage, contactStatusLabel } from "./contact-inbox-labels";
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

  const statusLabel = (status: string) => contactStatusLabel(status, t);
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
      <AdminFilterBar
        data-testid="contact-filters"
        submitLabel={t("filter")}
        resetLabel={tCommon("resetFilters")}
        resetHref={`/${locale}/admin/contact?status=${filter}`}
        hiddenFields={{ status: filter }}
        controls={[
          {
            kind: "search",
            name: "q",
            label: t("contactSearchPlaceholder"),
            placeholder: t("contactSearchPlaceholder"),
            defaultValue: query.q,
          },
          {
            kind: "select",
            name: "assignee",
            label: t("contactFilterAssignee"),
            options: [
              { value: "", label: t("contactFilterAll") },
              ...staff.map((member) => ({ value: member.id, label: member.email })),
              { value: "unassigned", label: t("contactUnassigned") },
            ],
            defaultValue: query.assignee ?? "",
          },
          {
            kind: "select",
            name: "tag",
            label: t("contactFilterTag"),
            options: [
              { value: "", label: t("contactFilterAll") },
              ...tags.map((tag) => ({ value: tag, label: tag })),
            ],
            defaultValue: query.tag ?? "",
          },
          {
            kind: "select",
            name: "sort",
            label: t("contactFilterSort"),
            options: [
              { value: "newest", label: t("contactSortNewest") },
              { value: "oldest", label: t("contactSortOldest") },
            ],
            defaultValue: sort,
          },
          { kind: "date", name: "from", label: t("contactFromDate"), defaultValue: query.from },
          { kind: "date", name: "to", label: t("contactToDate"), defaultValue: query.to },
        ]}
      />

      <p className="text-sm">
        <Link href={exportHref} className="underline underline-offset-2">
          {t("contactExportCsv")}
        </Link>
      </p>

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
