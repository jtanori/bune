import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter, searchPattern } from "../_pagination";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { db } from "@/infrastructure/db/client";
import { orders, users } from "@/infrastructure/db/schema";
import { and, desc, eq, inArray, ilike, or, sql } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { assignOrderAction, updateOrderStatusAction } from "@/app/actions/portal";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFilterBar } from "@/components/surfaces/admin/admin-filter-bar";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { TableCell, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

const STATUS_OPTIONS = ["pending_payment", "paid", "fulfilled", "cancelled"] as const;

interface AdminOrdersPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}

/**
 * Admin order list (ISS-117 DASH-P1-AC-02): status filter + search (order
 * number, customer email), each row linking to the immutable-snapshot detail
 * page. Admin-only (`orders:view_all`).
 */
async function AdminOrdersPage({ params, searchParams }: AdminOrdersPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const { q = "", status = "" } = query;
  const page = pageNumber(query.page);

  const t = await getTranslations({ locale, namespace: "Admin" });
  const tCommon = await getTranslations({ locale, namespace: "common" });

  // Join customer email so search/display can resolve user-backed orders.
  const rows = await db
    .select({
      order: orders,
      customerEmail: users.email,
    })
    .from(orders)
    .leftJoin(users, eq(orders.userId, users.id))
    .where(
      and(
        status ? eq(orders.status, status) : undefined,
        q.trim()
          ? or(
              ilike(orders.orderNumber, searchPattern(q)),
              ilike(sql`coalesce(${users.email}, ${orders.guestEmail}, '')`, searchPattern(q)),
            )
          : undefined,
      ),
    )
    .orderBy(desc(orders.createdAt), desc(orders.id))
    .limit(PAGE_SIZE + 1)
    .offset((page - 1) * PAGE_SIZE);

  const staffUsers = await db
    .select({ id: users.id, email: users.email, role: users.role })
    .from(users)
    .where(inArray(users.role, ["collaborator" as any, "admin" as any, "owner" as any]));

  const filtered = rows.slice(0, PAGE_SIZE);
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/orders`,
    query,
    page,
    rows.length > PAGE_SIZE,
  );

  return (
    <AdminTemplate
      title={t("orders")}
      toolbar={
        <AdminFilterBar
          data-testid="orders-filter"
          submitLabel={t("filter")}
          controls={[
            {
              kind: "search",
              name: "q",
              label: t("searchOrdersPlaceholder"),
              placeholder: t("searchOrdersPlaceholder"),
              defaultValue: q,
            },
            {
              kind: "select",
              name: "status",
              label: t("status"),
              defaultValue: status,
              options: [
                { value: "", label: t("allStatuses") },
                ...STATUS_OPTIONS.map((s) => ({ value: s, label: s })),
              ],
            },
          ]}
        />
      }
    >
      <AdminDataTable
        caption={t("orders")}
        columns={[
          { id: "orderNumber", header: t("orderNumber") },
          { id: "customer", header: t("customer") },
          { id: "amount", header: t("amount"), align: "end" },
          { id: "status", header: t("status") },
          { id: "assignedTo", header: t("assignedTo") },
          { id: "updateStatus", header: t("updateStatus") },
          { id: "view", header: t("view"), align: "end" },
        ]}
        rows={filtered}
        footer={footer}
        rowKey={(row) => row.order.id}
        emptyTitle={t("noOrdersFound")}
        emptyDescription={tCommon("resetFilters")}
        renderRow={({ order, customerEmail }) => (
          <TableRow className="align-middle">
            <TableCell className="font-mono font-medium">
              <Link
                href={`/${locale}/admin/orders/${order.orderNumber}`}
                className="text-fg-link underline-offset-2 hover:text-fg-link-hover hover:underline"
                data-testid="order-detail-link"
              >
                {order.orderNumber}
              </Link>
            </TableCell>
            <TableCell className="text-xs text-fg-muted">
              {customerEmail ?? order.guestEmail ?? "—"}
            </TableCell>
            <TableCell className="text-end">
              {formatMoney(order.totalInCents, order.currency as CurrencyCode, locale)}
            </TableCell>
            <TableCell>
              <AdminStatusBadge status={order.status} />
            </TableCell>
            <TableCell>
              <form action={assignOrderAction} className="flex items-center gap-2">
                <input type="hidden" name="orderId" value={order.id} />
                <Select
                  name="collaboratorId"
                  size="sm"
                  defaultValue={order.assignedToUserId ?? ""}
                  aria-label={t("assignedTo")}
                  className="w-max min-w-32"
                >
                  <option value="">{t("unassigned")}</option>
                  {staffUsers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.email} ({s.role})
                    </option>
                  ))}
                </Select>
                <Button type="submit" size="sm" variant="primary">
                  {t("assign")}
                </Button>
              </form>
            </TableCell>
            <TableCell>
              <form action={updateOrderStatusAction} className="flex items-center gap-2">
                <input type="hidden" name="orderId" value={order.id} />
                <Select
                  name="status"
                  size="sm"
                  defaultValue={order.status}
                  aria-label={t("updateStatus")}
                  className="w-max"
                >
                  <option value="paid">paid</option>
                  <option value="fulfilled">fulfilled</option>
                  <option value="cancelled">cancelled</option>
                </Select>
                <Button type="submit" size="sm" variant="outline">
                  {t("updateStatus")}
                </Button>
              </form>
            </TableCell>
            <TableCell className="text-end">
              <Button asChild size="sm" variant="outline">
                <Link
                  href={`/${locale}/admin/orders/${order.orderNumber}`}
                  className="whitespace-nowrap"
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

const AuthorizedList = withListBoundary(AdminOrdersPage);

export default async function AuthorizedAdminOrdersPage(
  props: Parameters<typeof AdminOrdersPage>[0],
) {
  const { locale } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "orders:view_all")) redirect(`/${locale}/admin`);
  return <AuthorizedList {...props} />;
}
