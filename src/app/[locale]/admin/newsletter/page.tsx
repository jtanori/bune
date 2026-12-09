import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter, type ListQuery } from "../_pagination";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import {
  countNewsletterSubscribers,
  listNewsletterSubscribers,
} from "@/modules/marketing/newsletter-service";
import {
  NEWSLETTER_STATUSES,
  isNewsletterStatus,
  type NewsletterStatus,
} from "@/modules/marketing/newsletter";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminFilterBar } from "@/components/surfaces/admin/admin-filter-bar";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

interface AdminNewsletterPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<ListQuery>;
}

function queryValue(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

/**
 * Newsletter subscriber viewer (ISS-117 DASH-P3-AC-03; lifecycle columns and
 * status filter added by ISS-127 AC-07).
 *
 * Admin-only (`users:manage` — the list and the export are PII). The list shows
 * what the audit needs: lifecycle status, the legal version accepted, and both
 * transition timestamps. The CSV export applies the same filters so an operator
 * can export exactly the view they are looking at (for example, everyone who
 * unsubscribed this quarter). Emails are never logged.
 */
async function AdminNewsletterPage({ params, searchParams }: AdminNewsletterPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const page = pageNumber(query.page);
  const statusParam = queryValue(query.status);
  const filter: NewsletterStatus | "all" = isNewsletterStatus(statusParam) ? statusParam : "all";
  const search = queryValue(query.q).trim();

  const t = await getTranslations({ locale, namespace: "Admin" });

  const [rows, totals] = await Promise.all([
    listNewsletterSubscribers({
      status: filter,
      search: search || undefined,
      limit: PAGE_SIZE + 1,
      offset: (page - 1) * PAGE_SIZE,
    }),
    countNewsletterSubscribers(),
  ]);

  const subscribers = rows.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/newsletter`,
    { ...query, ...(filter === "all" ? {} : { status: filter }), ...(search ? { q: search } : {}) },
    page,
    rows.length > PAGE_SIZE,
  );

  const exportHref = [
    `/${locale}/admin/newsletter/export`,
    `?${new URLSearchParams({
      ...(filter === "all" ? {} : { status: filter }),
      ...(search ? { q: search } : {}),
    }).toString()}`,
  ].join("");

  const statusLabel = (status: string) =>
    status === "unsubscribed" ? t("newsletterStatusUnsubscribed") : t("newsletterStatusSubscribed");

  return (
    <AdminTemplate
      title={t("newsletter")}
      description={t("newsletterSubtitle")}
      data-testid="admin-newsletter"
      actions={
        <Button asChild variant="primary" size="sm">
          <a href={exportHref} data-testid="newsletter-export-link">
            {t("exportCsv")}
          </a>
        </Button>
      }
      toolbar={
        <AdminTabNav
          label={t("newsletter")}
          items={[
            {
              id: "all",
              label: `${t("newsletterFilterAll")} (${totals.total})`,
              href: `/${locale}/admin/newsletter`,
              current: filter === "all",
              testId: "newsletter-filter-all",
            },
            ...NEWSLETTER_STATUSES.map((status) => ({
              id: status,
              label: `${statusLabel(status)} (${totals[status]})`,
              href: `/${locale}/admin/newsletter?status=${status}`,
              current: filter === status,
              testId: `newsletter-filter-${status}`,
            })),
          ]}
        />
      }
    >
      <AdminFilterBar
        data-testid="newsletter-filter"
        submitLabel={t("filter")}
        resetHref={`/${locale}/admin/newsletter`}
        hiddenFields={filter === "all" ? undefined : { status: filter }}
        controls={[
          {
            kind: "search",
            name: "q",
            label: t("searchSubscribersPlaceholder"),
            placeholder: t("searchSubscribersPlaceholder"),
            defaultValue: search,
          },
        ]}
      />

      <p className="text-xs text-fg-muted">
        {t("subscriberCount", { total: totals.total })} · {t("exportCsvNote")}
      </p>

      <AdminDataTable
        caption={t("newsletter")}
        columns={[
          { id: "email", header: t("email") },
          { id: "status", header: t("status") },
          { id: "source", header: t("source") },
          { id: "consent", header: t("newsletterConsentVersion") },
          { id: "subscribedAt", header: t("subscribedAt") },
          { id: "unsubscribedAt", header: t("newsletterUnsubscribedAt") },
        ]}
        rows={subscribers}
        footer={footer}
        rowKey={(subscriber) => subscriber.id}
        emptyTitle={t("noSubscribers")}
        renderRow={(subscriber) => (
          <TableRow data-testid={`newsletter-row-${subscriber.id}`}>
            <TableCell className="font-medium">
              <Link
                href={`/${locale}/admin/newsletter?q=${encodeURIComponent(subscriber.email)}`}
                prefetch={false}
                className="underline underline-offset-2"
              >
                {subscriber.email}
              </Link>
            </TableCell>
            <TableCell>
              <AdminStatusBadge
                status={subscriber.status}
                tone={subscriber.status === "unsubscribed" ? "warning" : "success"}
                label={statusLabel(subscriber.status)}
              />
            </TableCell>
            <TableCell className="text-xs text-fg-muted">{subscriber.source}</TableCell>
            <TableCell className="text-xs text-fg-muted">
              {subscriber.consentVersion ?? t("newsletterConsentUnknown")}
            </TableCell>
            <TableCell className="text-xs text-fg-muted">
              {(subscriber.subscribedAt ?? subscriber.createdAt).toLocaleString(locale)}
            </TableCell>
            <TableCell className="text-xs text-fg-muted">
              {subscriber.unsubscribedAt ? subscriber.unsubscribedAt.toLocaleString(locale) : "—"}
            </TableCell>
          </TableRow>
        )}
      />
    </AdminTemplate>
  );
}

const AuthorizedList = withListBoundary(AdminNewsletterPage);

export default async function AuthorizedAdminNewsletterPage(
  props: Parameters<typeof AdminNewsletterPage>[0],
) {
  const { locale } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "users:manage")) redirect(`/${locale}/admin`);
  return <AuthorizedList {...props} />;
}
