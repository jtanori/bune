import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { db } from "@/infrastructure/db/client";
import { users } from "@/infrastructure/db/schema";
import { and, desc, eq, sql } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFilterBar } from "@/components/surfaces/admin/admin-filter-bar";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

interface AdminCustomersPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string }>;
}

/**
 * Customer lookup list (ISS-117 DASH-P2-AC-02): search by email, link to the
 * support detail view. Deliberately free of analytics — lookup only.
 * Admin-only (`users:manage`).
 */
export default async function AdminCustomersPage({
  params,
  searchParams,
}: AdminCustomersPageProps) {
  const { locale } = await params;
  const { q = "" } = await searchParams;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "users:manage")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const needle = q.trim();

  const customers = await db
    .select({
      id: users.id,
      email: users.email,
      isActive: users.isActive,
      mfaEnabled: users.mfaEnabled,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(
      needle
        ? and(
            eq(users.role, "customer"),
            sql`lower(${users.email}) like lower(${"%" + needle + "%"})`,
          )
        : eq(users.role, "customer"),
    )
    .orderBy(desc(users.createdAt))
    .limit(100);

  return (
    <AdminTemplate
      title={t("customers")}
      description={t("customersSubtitle")}
      data-testid="admin-customers"
      toolbar={
        <AdminFilterBar
          data-testid="customers-filter"
          submitLabel={t("filter")}
          controls={[
            {
              kind: "search",
              name: "q",
              label: t("searchCustomersPlaceholder"),
              placeholder: t("searchCustomersPlaceholder"),
              defaultValue: q,
            },
          ]}
        />
      }
    >
      <AdminDataTable
        caption={t("customers")}
        columns={[
          { id: "email", header: t("email") },
          { id: "status", header: t("status") },
          { id: "mfa", header: t("mfa") },
          { id: "joined", header: t("joined") },
          { id: "actions", header: t("actions"), align: "end" },
        ]}
        rows={customers}
        rowKey={(customer) => customer.id}
        emptyTitle={t("noCustomersFound")}
        renderRow={(customer) => (
          <TableRow>
            <TableCell className="font-medium">{customer.email}</TableCell>
            <TableCell>
              <AdminStatusBadge
                status={customer.isActive ? "active" : "inactive"}
                label={customer.isActive ? t("active") : t("inactive")}
              />
            </TableCell>
            <TableCell className="text-xs text-fg-muted">
              {customer.mfaEnabled ? t("mfaOn") : t("mfaOff")}
            </TableCell>
            <TableCell className="text-xs text-fg-muted">
              {customer.createdAt.toLocaleDateString(locale)}
            </TableCell>
            <TableCell className="text-end">
              <Button asChild size="sm" variant="outline">
                <Link
                  href={`/${locale}/admin/customers/${customer.id}`}
                  data-testid="customer-detail-link"
                >
                  {t("view")}
                </Link>
              </Button>
            </TableCell>
          </TableRow>
        )}
      />
    </AdminTemplate>
  );
}
