import { withListBoundary } from "../../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter, type ListQuery } from "../../_pagination";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { db } from "@/infrastructure/db/client";
import { users, orders, bookings, deliverables } from "@/infrastructure/db/schema";
import { eq, or, desc } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { TableCell, TableRow } from "@/components/ui/table";

export const dynamic = "force-dynamic";

interface AdminCustomerDetailPageProps {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<ListQuery>;
}

/**
 * Customer support detail (ISS-117 DASH-P2-AC-02): contact card, order
 * history, session history, and deliverables status. Lookup only — no
 * analytics. Admin-only (`users:manage`).
 *
 * Monetary totals appear here for admins only; collaborators are redirected by
 * the guard and the collaborator surfaces never select money columns
 * (DASH-P23-AC-04).
 */
async function CustomerDetailContent({
  params,
  searchParams,
  customer,
}: AdminCustomerDetailPageProps & { customer: typeof users.$inferSelect }) {
  const { locale, id } = await params;
  const query = await searchParams;
  const ordersPage = pageNumber(query.ordersPage);
  const sessionsPage = pageNumber(query.sessionsPage);
  const filesPage = pageNumber(query.filesPage);

  const t = await getTranslations({ locale, namespace: "Admin" });

  const [ordersResult, bookingsResult, deliverablesResult] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(eq(orders.userId, customer.id))
      .orderBy(desc(orders.createdAt), desc(orders.id))
      .limit(PAGE_SIZE + 1)
      .offset((ordersPage - 1) * PAGE_SIZE),
    db
      .select()
      .from(bookings)
      .where(or(eq(bookings.userId, customer.id), eq(bookings.customerEmail, customer.email)))
      .orderBy(desc(bookings.scheduledStartAt), desc(bookings.id))
      .limit(PAGE_SIZE + 1)
      .offset((sessionsPage - 1) * PAGE_SIZE),
    db
      .select()
      .from(deliverables)
      .where(eq(deliverables.userId, customer.id))
      .orderBy(desc(deliverables.createdAt), desc(deliverables.id))
      .limit(PAGE_SIZE + 1)
      .offset((filesPage - 1) * PAGE_SIZE),
  ]);

  const customerOrders = ordersResult.slice(0, PAGE_SIZE);
  const customerBookings = bookingsResult.slice(0, PAGE_SIZE);
  const customerDeliverables = deliverablesResult.slice(0, PAGE_SIZE);
  const path = `/${locale}/admin/customers/${id}`;
  const ordersFooter = await paginationFooter(
    locale,
    path,
    query,
    ordersPage,
    ordersResult.length > PAGE_SIZE,
    "ordersPage",
    t("orders"),
  );
  const sessionsFooter = await paginationFooter(
    locale,
    path,
    query,
    sessionsPage,
    bookingsResult.length > PAGE_SIZE,
    "sessionsPage",
    t("sessions"),
  );
  const filesFooter = await paginationFooter(
    locale,
    path,
    query,
    filesPage,
    deliverablesResult.length > PAGE_SIZE,
    "filesPage",
    t("deliverables"),
  );

  return (
    <AdminTemplate
      title={customer.email}
      data-testid="admin-customer-detail"
      breadcrumbs={[
        { label: t("customers"), href: `/${locale}/admin/customers` },
        { label: customer.email },
      ]}
    >
      {/* Contact card */}
      <AdminFormSection title={t("contact")} headingLevel="h2">
        <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          {[
            { label: t("role"), value: <span className="capitalize">{customer.role}</span> },
            {
              label: t("status"),
              value: customer.isActive ? t("active") : t("inactive"),
            },
            { label: t("mfa"), value: customer.mfaEnabled ? t("mfaOn") : t("mfaOff") },
            {
              label: t("joined"),
              value: customer.createdAt.toLocaleDateString(locale),
            },
          ].map((item) => (
            <div key={item.label}>
              <dt className="text-2xs font-semibold uppercase tracking-wide text-fg-subtle">
                {item.label}
              </dt>
              <dd className="text-fg-default">{item.value}</dd>
            </div>
          ))}
        </dl>
      </AdminFormSection>

      {/* Order history */}
      <AdminFormSection title={t("orderHistory")} headingLevel="h2">
        <AdminDataTable
          caption={t("orderHistory")}
          columns={[
            { id: "orderNumber", header: t("orderNumber") },
            { id: "placedOn", header: t("placedOn") },
            { id: "status", header: t("status") },
            { id: "total", header: t("total"), align: "end" },
          ]}
          rows={customerOrders}
          footer={ordersFooter}
          rowKey={(order) => order.id}
          emptyTitle={t("noOrdersYet")}
          renderRow={(order) => (
            <TableRow>
              <TableCell className="font-mono text-xs">
                <Link
                  href={`/${locale}/admin/orders/${order.orderNumber}`}
                  className="text-fg-link underline-offset-2 hover:text-fg-link-hover hover:underline"
                >
                  {order.orderNumber}
                </Link>
              </TableCell>
              <TableCell className="text-xs text-fg-muted">
                {order.createdAt.toLocaleDateString(locale)}
              </TableCell>
              <TableCell>
                <AdminStatusBadge status={order.status} />
              </TableCell>
              <TableCell className="text-end text-xs font-medium">
                {formatMoney(order.totalInCents, order.currency as CurrencyCode, locale)}
              </TableCell>
            </TableRow>
          )}
        />
      </AdminFormSection>

      {/* Session history */}
      <AdminFormSection title={t("sessionHistory")} headingLevel="h2">
        <AdminDataTable
          caption={t("sessionHistory")}
          columns={[
            { id: "bookingNumber", header: t("bookingNumber") },
            { id: "start", header: t("start") },
            { id: "status", header: t("status") },
          ]}
          rows={customerBookings}
          footer={sessionsFooter}
          rowKey={(booking) => booking.id}
          emptyTitle={t("noSessionsYet")}
          renderRow={(booking) => (
            <TableRow>
              <TableCell className="font-mono text-xs">{booking.bookingNumber}</TableCell>
              <TableCell className="text-xs text-fg-muted">
                {new Date(booking.scheduledStartAt).toLocaleString(locale)}
              </TableCell>
              <TableCell>
                <AdminStatusBadge status={booking.status} />
              </TableCell>
            </TableRow>
          )}
        />
      </AdminFormSection>

      {/* Deliverables status */}
      <AdminFormSection title={t("deliverablesStatus")} headingLevel="h2">
        <AdminDataTable
          caption={t("deliverablesStatus")}
          columns={[
            { id: "title", header: t("deliverableTitle") },
            { id: "fileSize", header: t("fileSize"), align: "end" },
            { id: "placedOn", header: t("placedOn") },
          ]}
          rows={customerDeliverables}
          footer={filesFooter}
          rowKey={(deliverable) => deliverable.id}
          emptyTitle={t("noDeliverablesYet")}
          renderRow={(deliverable) => (
            <TableRow>
              <TableCell className="font-medium">{deliverable.title}</TableCell>
              <TableCell className="text-end text-xs text-fg-muted">
                {Math.max(1, Math.round(deliverable.fileSize / 1024))} KB
              </TableCell>
              <TableCell className="text-xs text-fg-muted">
                {deliverable.createdAt.toLocaleDateString(locale)}
              </TableCell>
            </TableRow>
          )}
        />
      </AdminFormSection>
    </AdminTemplate>
  );
}

const CustomerHistory = withListBoundary(CustomerDetailContent);

// Establish authorization and existence BEFORE any history fallback emits headers.
export default async function AdminCustomerDetailPage(props: AdminCustomerDetailPageProps) {
  const { locale, id } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "users:manage")) redirect(`/${locale}/admin`);
  const [customer] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!customer) notFound();
  return <CustomerHistory {...props} customer={customer} />;
}
