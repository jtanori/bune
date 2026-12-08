import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import {
  orders,
  orderItems,
  orderAddresses,
  payments,
  bookings,
  users,
} from "@/infrastructure/db/schema";
import { eq, desc, inArray } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { assignOrderAction, updateOrderStatusAction } from "@/app/actions/portal";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  OrderAddressBlock,
  OrderBookingsList,
  OrderLineItemsTable,
  OrderPaymentsList,
  OrderTotalsFooter,
} from "./order-detail-regions";

export const dynamic = "force-dynamic";

interface OrderDetailPageProps {
  params: Promise<{ locale: string; orderNumber: string }>;
}

/**
 * Admin order detail (ISS-117 DASH-P1-AC-02): renders the immutable purchase
 * snapshot — line items with `options_snapshot` (ISS-115), address snapshot,
 * payment status/provider, and the linked booking — plus fulfill/cancel and
 * assign actions. Admin-only (`orders:view_all`); collaborators are redirected.
 */
export default async function AdminOrderDetailPage({ params }: OrderDetailPageProps) {
  const { locale, orderNumber } = await params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "orders:view_all")) {
    redirect(`/${locale}/admin`);
  }

  const [order] = await db
    .select()
    .from(orders)
    .where(eq(orders.orderNumber, orderNumber))
    .limit(1);
  if (!order) notFound();

  const [items, addresses, orderPayments, orderBookings, customer, assignee, staff] =
    await Promise.all([
      db.select().from(orderItems).where(eq(orderItems.orderId, order.id)),
      db.select().from(orderAddresses).where(eq(orderAddresses.orderId, order.id)),
      db
        .select()
        .from(payments)
        .where(eq(payments.orderId, order.id))
        .orderBy(desc(payments.createdAt)),
      db
        .select()
        .from(bookings)
        .where(eq(bookings.orderId, order.id))
        .orderBy(bookings.scheduledStartAt),
      order.userId
        ? db.select({ email: users.email }).from(users).where(eq(users.id, order.userId)).limit(1)
        : Promise.resolve([]),
      order.assignedToUserId
        ? db
            .select({ email: users.email })
            .from(users)
            .where(eq(users.id, order.assignedToUserId))
            .limit(1)
        : Promise.resolve([]),
      db
        .select({ id: users.id, email: users.email, role: users.role })
        .from(users)
        .where(inArray(users.role, ["collaborator" as any, "admin" as any, "owner" as any])),
    ]);

  const t = await getTranslations({ locale, namespace: "Admin" });
  const money = (cents: number) => formatMoney(cents, order.currency as CurrencyCode, locale);
  const shipping = addresses.find((a) => a.type === "shipping");
  const billing = addresses.find((a) => a.type === "billing");
  const customerEmail = customer[0]?.email ?? order.guestEmail ?? t("guestCustomer");

  return (
    <AdminTemplate
      title={`${t("orderNumber")}: ${order.orderNumber}`}
      description={`${t("placedOn")}: ${order.createdAt.toLocaleString(locale)} · ${t("customer")}: ${customerEmail}`}
      data-testid="admin-order-detail"
      breadcrumbs={[
        { label: t("orders"), href: `/${locale}/admin/orders` },
        { label: order.orderNumber },
      ]}
      actions={
        <AdminStatusBadge status={order.status} size="md" data-testid="order-status-badge" />
      }
    >
      {/* Actions: fulfill / cancel / assign */}
      <AdminFormSection title={t("orderActions")}>
        <div className="flex flex-wrap items-end gap-3">
          <form action={updateOrderStatusAction}>
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="status" value="fulfilled" />
            <Button type="submit" variant="primary" size="sm" data-testid="mark-fulfilled">
              {t("markFulfilled")}
            </Button>
          </form>
          <form action={updateOrderStatusAction}>
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="status" value="cancelled" />
            <Button type="submit" variant="destructive" size="sm" data-testid="cancel-order">
              {t("cancelOrder")}
            </Button>
          </form>
          <form action={assignOrderAction} className="flex items-end gap-2">
            <input type="hidden" name="orderId" value={order.id} />
            <Select
              name="collaboratorId"
              size="sm"
              defaultValue={order.assignedToUserId ?? ""}
              aria-label={t("assignedTo")}
              className="w-max min-w-40"
            >
              <option value="">{t("unassigned")}</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.email}
                </option>
              ))}
            </Select>
            <Button type="submit" variant="secondary" size="sm">
              {t("assign")}
            </Button>
          </form>
        </div>
        <p className="text-2xs text-fg-muted">{t("manualRefundNote")}</p>
        {assignee[0]?.email && (
          <p className="text-2xs text-fg-muted">
            {t("assignedTo")}: <span className="font-medium">{assignee[0].email}</span>
          </p>
        )}
      </AdminFormSection>

      {/* Line items (immutable snapshot incl. options_snapshot — ISS-115) */}
      <AdminFormSection title={t("lineItems")}>
        <OrderLineItemsTable
          rows={items.map((item) => ({
            id: item.id,
            productTitle: item.productTitle,
            variantName: item.variantName,
            sku: item.sku,
            unitPriceInCents: item.unitPriceInCents,
            quantity: item.quantity,
            totalPriceInCents: item.totalPriceInCents,
            optionsSnapshot: item.optionsSnapshot,
          }))}
          currency={order.currency}
          locale={locale}
          labels={{
            caption: t("lineItems"),
            product: t("product"),
            sku: "SKU",
            unitPrice: t("unitPrice"),
            qty: t("qty"),
            lineTotal: t("lineTotal"),
          }}
          footer={
            <OrderTotalsFooter
              rows={[
                { label: t("subtotal"), value: money(order.subtotalInCents) },
                { label: t("tax"), value: money(order.taxInCents) },
                { label: t("shipping"), value: money(order.shippingInCents) },
              ]}
              totalLabel={t("total")}
              total={money(order.totalInCents)}
            />
          }
        />
      </AdminFormSection>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Addresses */}
        <AdminFormSection title={t("addresses")}>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <OrderAddressBlock
              label={t("shippingAddress")}
              address={shipping}
              empty={t("noAddress")}
            />
            <OrderAddressBlock
              label={t("billingAddress")}
              address={billing}
              empty={t("noAddress")}
            />
          </div>
        </AdminFormSection>

        {/* Payments */}
        <AdminFormSection title={t("payments")}>
          <OrderPaymentsList
            payments={orderPayments.map((payment) => ({
              id: payment.id,
              provider: payment.provider,
              status: payment.status,
              amountInCents: payment.amountInCents,
            }))}
            currency={order.currency}
            locale={locale}
            emptyLabel={t("noPayments")}
          />
        </AdminFormSection>
      </div>

      {/* Linked bookings */}
      <AdminFormSection title={t("linkedBookings")}>
        <OrderBookingsList
          bookings={orderBookings.map((booking) => ({
            id: booking.id,
            bookingNumber: booking.bookingNumber,
            status: booking.status,
            scheduledStartAt: booking.scheduledStartAt,
            durationMinutes: booking.durationMinutes,
            meetingUrl: booking.meetingUrl,
          }))}
          locale={locale}
          emptyLabel={t("noBookings")}
          meetingLinkLabel={t("meetingLink")}
        />
      </AdminFormSection>
    </AdminTemplate>
  );
}
