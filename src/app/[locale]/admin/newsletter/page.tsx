import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter, type ListQuery } from "../_pagination";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { newsletterSubscribers } from "@/infrastructure/db/schema";
import { desc, sql } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

interface AdminNewsletterPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<ListQuery>;
}

/**
 * Newsletter subscriber viewer (ISS-117 DASH-P3-AC-03): recent subscribers
 * + a server-route CSV export (streamed `text/csv`). Requires the ISS-114
 * `newsletter_subscribers` table. Admin-only (`users:manage` — the export is
 * PII; no email is ever logged). One-click unsubscribe remains out of scope
 * for v1 (see PAGES_SPEC §6.4).
 */
async function AdminNewsletterPage({ params, searchParams }: AdminNewsletterPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const page = pageNumber(query.page);

  const t = await getTranslations({ locale, namespace: "Admin" });

  const [result, totals] = await Promise.all([
    db
      .select({
        id: newsletterSubscribers.id,
        email: newsletterSubscribers.email,
        source: newsletterSubscribers.source,
        createdAt: newsletterSubscribers.createdAt,
      })
      .from(newsletterSubscribers)
      .orderBy(desc(newsletterSubscribers.createdAt), desc(newsletterSubscribers.id))
      .limit(PAGE_SIZE + 1)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(newsletterSubscribers)
      .then((rows) => rows[0]?.count ?? 0),
  ]);

  const subscribers = result.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/newsletter`,
    query,
    page,
    result.length > PAGE_SIZE,
  );

  return (
    <AdminTemplate
      title={t("newsletter")}
      description={t("newsletterSubtitle")}
      data-testid="admin-newsletter"
      actions={
        <Button asChild variant="primary" size="sm">
          <a href={`/${locale}/admin/newsletter/export`} data-testid="newsletter-export-link">
            {t("exportCsv")}
          </a>
        </Button>
      }
    >
      <p className="text-xs text-fg-muted">
        {t("subscriberCount", { total: totals })} · {t("exportCsvNote")}
      </p>

      <AdminDataTable
        caption={t("newsletter")}
        columns={[
          { id: "email", header: t("email") },
          { id: "source", header: t("source") },
          { id: "subscribedAt", header: t("subscribedAt") },
        ]}
        rows={subscribers}
        footer={footer}
        rowKey={(subscriber) => subscriber.id}
        emptyTitle={t("noSubscribers")}
        renderRow={(subscriber) => (
          <TableRow>
            <TableCell className="font-medium">{subscriber.email}</TableCell>
            <TableCell className="text-xs text-fg-muted">{subscriber.source}</TableCell>
            <TableCell className="text-xs text-fg-muted">
              {subscriber.createdAt.toLocaleString(locale)}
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
