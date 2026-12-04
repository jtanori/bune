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
      db.select().from(payments).where(eq(payments.orderId, order.id)).orderBy(desc(payments.createdAt)),
      db.select().from(bookings).where(eq(bookings.orderId, order.id)).orderBy(bookings.scheduledStartAt),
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
    <div className="space-y-6" data-testid="admin-order-detail">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <a href={`/${locale}/admin/orders`} className="text-xs font-semibold text-sky-600 hover:underline">
            ← {t("backToOrders")}
          </a>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
            {t("orderNumber")}: <span className="font-mono">{order.orderNumber}</span>
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {t("placedOn")}: {order.createdAt.toLocaleString(locale)} · {t("customer")}: {customerEmail}
          </p>
        </div>
        <span
          data-testid="order-status-badge"
          className="inline-flex items-center rounded-full bg-slate-900 px-3 py-1 text-xs font-bold capitalize text-white"
        >
          {order.status}
        </span>
      </div>

      {/* Actions: fulfill / cancel / assign */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold uppercase text-slate-500">{t("orderActions")}</h2>
        <div className="mt-3 flex flex-wrap items-end gap-4">
          <form action={updateOrderStatusAction} className="flex items-center gap-2">
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="status" value="fulfilled" />
            <button
              type="submit"
              data-testid="mark-fulfilled"
              className="rounded-md bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              {t("markFulfilled")}
            </button>
          </form>
          <form action={updateOrderStatusAction} className="flex items-center gap-2">
            <input type="hidden" name="orderId" value={order.id} />
            <input type="hidden" name="status" value="cancelled" />
            <button
              type="submit"
              data-testid="cancel-order"
              className="rounded-md border border-red-300 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
            >
              {t("cancelOrder")}
            </button>
          </form>
          <form action={assignOrderAction} className="flex items-center gap-2">
            <input type="hidden" name="orderId" value={order.id} />
            <select
              name="collaboratorId"
              defaultValue={order.assignedToUserId ?? ""}
              className="rounded-md border border-slate-300 bg-white px-2 py-2 text-xs"
            >
              <option value="">{t("unassigned")}</option>
              {staff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.email}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              {t("assign")}
            </button>
          </form>
        </div>
        <p className="mt-3 text-[11px] text-slate-500">{t("manualRefundNote")}</p>
        {assignee[0]?.email && (
          <p className="mt-1 text-[11px] text-slate-600">
            {t("assignedTo")}: <span className="font-medium">{assignee[0].email}</span>
          </p>
        )}
      </div>

      {/* Line items (immutable snapshot incl. options_snapshot — ISS-115) */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 px-5 py-3 text-sm font-bold uppercase text-slate-500">
          {t("lineItems")}
        </h2>
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
            <tr>
              <th className="px-5 py-2">{t("product")}</th>
              <th className="px-5 py-2">SKU</th>
              <th className="px-5 py-2 text-right">{t("unitPrice")}</th>
              <th className="px-5 py-2 text-right">{t("qty")}</th>
              <th className="px-5 py-2 text-right">{t("lineTotal")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {items.map((item) => (
              <tr key={item.id} className="align-top">
                <td className="px-5 py-3">
                  <div className="font-medium text-slate-900">{item.productTitle}</div>
                  <div className="text-xs text-slate-500">{item.variantName}</div>
                  {item.optionsSnapshot.length > 0 && (
                    <ul className="mt-1 space-y-0.5" data-testid="options-snapshot">
                      {item.optionsSnapshot.map((opt, i) => (
                        <li key={`${opt.optionId}-${i}`} className="text-[11px] text-slate-600">
                          {opt.optionName}:{" "}
                          <span className="font-medium">{opt.text ?? opt.valueLabel ?? ""}</span>
                          {opt.priceDeltaInCents > 0 && (
                            <span className="text-slate-400"> (+{money(opt.priceDeltaInCents)})</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </td>
                <td className="px-5 py-3 font-mono text-xs text-slate-600">{item.sku}</td>
                <td className="px-5 py-3 text-right">{money(item.unitPriceInCents)}</td>
                <td className="px-5 py-3 text-right">{item.quantity}</td>
                <td className="px-5 py-3 text-right font-medium">{money(item.totalPriceInCents)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-50 text-sm">
            <tr>
              <td colSpan={4} className="px-5 py-1.5 text-right text-slate-500">{t("subtotal")}</td>
              <td className="px-5 py-1.5 text-right">{money(order.subtotalInCents)}</td>
            </tr>
            <tr>
              <td colSpan={4} className="px-5 py-1.5 text-right text-slate-500">{t("tax")}</td>
              <td className="px-5 py-1.5 text-right">{money(order.taxInCents)}</td>
            </tr>
            <tr>
              <td colSpan={4} className="px-5 py-1.5 text-right text-slate-500">{t("shipping")}</td>
              <td className="px-5 py-1.5 text-right">{money(order.shippingInCents)}</td>
            </tr>
            <tr className="border-t border-slate-200">
              <td colSpan={4} className="px-5 py-2 text-right font-bold text-slate-900">{t("total")}</td>
              <td className="px-5 py-2 text-right font-bold text-slate-900" data-testid="order-total">
                {money(order.totalInCents)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Addresses */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold uppercase text-slate-500">{t("addresses")}</h2>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <AddressBlock label={t("shippingAddress")} address={shipping} empty={t("noAddress")} />
            <AddressBlock label={t("billingAddress")} address={billing} empty={t("noAddress")} />
          </div>
        </div>

        {/* Payments */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold uppercase text-slate-500">{t("payments")}</h2>
          {orderPayments.length === 0 ? (
            <p className="mt-3 text-xs text-slate-500">{t("noPayments")}</p>
          ) : (
            <ul className="mt-3 space-y-2 text-sm">
              {orderPayments.map((p) => (
                <li key={p.id} className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0">
                  <span className="font-medium text-slate-900">{p.provider}</span>
                  <span className="text-xs capitalize text-slate-600">{p.status}</span>
                  <span className="text-xs text-slate-500">{money(p.amountInCents)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Linked bookings */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold uppercase text-slate-500">{t("linkedBookings")}</h2>
        {orderBookings.length === 0 ? (
          <p className="mt-3 text-xs text-slate-500">{t("noBookings")}</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm" data-testid="linked-bookings">
            {orderBookings.map((b) => (
              <li key={b.id} className="rounded-lg border border-slate-100 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-medium text-slate-900">{b.bookingNumber}</span>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
                    {b.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">
                  {new Date(b.scheduledStartAt).toLocaleString(locale)} — {b.durationMinutes} min
                </p>
                {b.meetingUrl && (
                  <a
                    href={b.meetingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-block text-xs font-semibold text-sky-600 hover:underline"
                  >
                    {t("meetingLink")} ↗
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function AddressBlock({
  label,
  address,
  empty,
}: {
  label: string;
  address: typeof orderAddresses.$inferSelect | undefined;
  empty: string;
}) {
  return (
    <div>
      <p className="text-xs font-bold uppercase text-slate-500">{label}</p>
      {address ? (
        <address className="mt-1 text-xs not-italic leading-relaxed text-slate-700">
          {address.fullName}
          <br />
          {address.line1}
          {address.line2 && (
            <>
              <br />
              {address.line2}
            </>
          )}
          <br />
          {address.city}, {address.state} {address.postalCode}
          <br />
          {address.country}
        </address>
      ) : (
        <p className="mt-1 text-xs text-slate-400">{empty}</p>
      )}
    </div>
  );
}
