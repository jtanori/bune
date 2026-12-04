import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { users, orders, bookings, deliverables } from "@/infrastructure/db/schema";
import { eq, or, desc } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";

export const dynamic = "force-dynamic";

interface AdminCustomerDetailPageProps {
  params: Promise<{ locale: string; id: string }>;
}

/**
 * Customer support detail (ISS-117 DASH-P2-AC-02): contact card, order
 * history, session history, and deliverables status. Lookup only — no
 * analytics. Admin-only (`users:manage`). Monetary totals appear here for
 * admins only; collaborators are redirected by the guard and the collaborator
 * surfaces never select money columns (DASH-P23-AC-04).
 */
export default async function AdminCustomerDetailPage({ params }: AdminCustomerDetailPageProps) {
  const { locale, id } = await params;

  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "users:manage")) {
    redirect(`/${locale}/admin`);
  }

  const [customer] = await db.select().from(users).where(eq(users.id, id)).limit(1);
  if (!customer) notFound();

  const t = await getTranslations({ locale, namespace: "Admin" });

  const [customerOrders, customerBookings, customerDeliverables] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(eq(orders.userId, customer.id))
      .orderBy(desc(orders.createdAt))
      .limit(50),
    db
      .select()
      .from(bookings)
      .where(
        or(eq(bookings.userId, customer.id), eq(bookings.customerEmail, customer.email)),
      )
      .orderBy(desc(bookings.scheduledStartAt))
      .limit(50),
    db
      .select()
      .from(deliverables)
      .where(eq(deliverables.userId, customer.id))
      .orderBy(desc(deliverables.createdAt))
      .limit(50),
  ]);

  return (
    <div className="space-y-6" data-testid="admin-customer-detail">
      <div>
        <a
          href={`/${locale}/admin/customers`}
          className="text-xs font-semibold text-sky-600 hover:underline"
        >
          ← {t("backToCustomers")}
        </a>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-900">{customer.email}</h1>
      </div>

      {/* Contact card */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-bold uppercase text-slate-500">{t("contact")}</h2>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-[11px] font-bold uppercase text-slate-400">{t("role")}</dt>
            <dd className="capitalize text-slate-900">{customer.role}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold uppercase text-slate-400">{t("status")}</dt>
            <dd className="text-slate-900">
              {customer.isActive ? t("active") : t("inactive")}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold uppercase text-slate-400">{t("mfa")}</dt>
            <dd className="text-slate-900">
              {customer.mfaEnabled ? t("mfaOn") : t("mfaOff")}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-bold uppercase text-slate-400">{t("joined")}</dt>
            <dd className="text-slate-900">
              {customer.createdAt.toLocaleDateString(locale)}
            </dd>
          </div>
        </dl>
      </section>

      {/* Order history */}
      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 px-5 py-3 text-sm font-bold uppercase text-slate-500">
          {t("orderHistory")}
        </h2>
        {customerOrders.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">{t("noOrdersYet")}</p>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-2">{t("orderNumber")}</th>
                <th className="px-5 py-2">{t("placedOn")}</th>
                <th className="px-5 py-2">{t("status")}</th>
                <th className="px-5 py-2 text-right">{t("total")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customerOrders.map((order) => (
                <tr key={order.id}>
                  <td className="px-5 py-2 font-mono text-xs">
                    <a
                      href={`/${locale}/admin/orders/${order.orderNumber}`}
                      className="text-sky-600 hover:underline"
                    >
                      {order.orderNumber}
                    </a>
                  </td>
                  <td className="px-5 py-2 text-xs text-slate-600">
                    {order.createdAt.toLocaleDateString(locale)}
                  </td>
                  <td className="px-5 py-2 text-xs capitalize text-slate-600">{order.status}</td>
                  <td className="px-5 py-2 text-right text-xs font-medium">
                    {formatMoney(order.totalInCents, order.currency as CurrencyCode, locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Session history */}
      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 px-5 py-3 text-sm font-bold uppercase text-slate-500">
          {t("sessionHistory")}
        </h2>
        {customerBookings.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">{t("noSessionsYet")}</p>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-2">{t("bookingNumber")}</th>
                <th className="px-5 py-2">{t("start")}</th>
                <th className="px-5 py-2">{t("status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customerBookings.map((booking) => (
                <tr key={booking.id}>
                  <td className="px-5 py-2 font-mono text-xs">{booking.bookingNumber}</td>
                  <td className="px-5 py-2 text-xs text-slate-600">
                    {new Date(booking.scheduledStartAt).toLocaleString(locale)}
                  </td>
                  <td className="px-5 py-2 text-xs capitalize text-slate-600">{booking.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* Deliverables status */}
      <section className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <h2 className="border-b border-slate-100 px-5 py-3 text-sm font-bold uppercase text-slate-500">
          {t("deliverablesStatus")}
        </h2>
        {customerDeliverables.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500">{t("noDeliverablesYet")}</p>
        ) : (
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
              <tr>
                <th className="px-5 py-2">{t("deliverableTitle")}</th>
                <th className="px-5 py-2">{t("fileSize")}</th>
                <th className="px-5 py-2">{t("placedOn")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customerDeliverables.map((deliverable) => (
                <tr key={deliverable.id}>
                  <td className="px-5 py-2 font-medium text-slate-900">{deliverable.title}</td>
                  <td className="px-5 py-2 text-xs text-slate-600">
                    {Math.max(1, Math.round(deliverable.fileSize / 1024))} KB
                  </td>
                  <td className="px-5 py-2 text-xs text-slate-600">
                    {deliverable.createdAt.toLocaleDateString(locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
