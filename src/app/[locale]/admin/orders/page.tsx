import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { orders, users } from "@/infrastructure/db/schema";
import { desc, eq, inArray } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { assignOrderAction, updateOrderStatusAction } from "@/app/actions/portal";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";

export const dynamic = "force-dynamic";

const STATUS_OPTIONS = ["pending_payment", "paid", "fulfilled", "cancelled"] as const;

interface AdminOrdersPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; status?: string }>;
}

/**
 * Admin order list (ISS-117 DASH-P1-AC-02): status filter + search (order
 * number, customer email), each row linking to the immutable-snapshot detail
 * page. Admin-only (`orders:view_all`).
 */
export default async function AdminOrdersPage({ params, searchParams }: AdminOrdersPageProps) {
  const { locale } = await params;
  const { q = "", status = "" } = await searchParams;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "orders:view_all")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });

  // Join customer email so search/display can resolve user-backed orders.
  const rows = await db
    .select({
      order: orders,
      customerEmail: users.email,
    })
    .from(orders)
    .leftJoin(users, eq(orders.userId, users.id))
    .orderBy(desc(orders.createdAt));

  const staffUsers = await db
    .select({ id: users.id, email: users.email, role: users.role })
    .from(users)
    .where(inArray(users.role, ["collaborator" as any, "admin" as any, "owner" as any]));

  const needle = q.trim().toLowerCase();
  const filtered = rows.filter((row) => {
    const order = row.order;
    if (status && order.status !== status) return false;
    if (!needle) return true;
    const customer = (row.customerEmail ?? order.guestEmail ?? "").toLowerCase();
    return (
      order.orderNumber.toLowerCase().includes(needle) ||
      customer.includes(needle)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-zinc-900">{t("orders")}</h2>
        <form method="GET" className="flex flex-wrap items-center gap-2" data-testid="orders-filter">
          <input
            type="search"
            name="q"
            defaultValue={q}
            placeholder={t("searchOrdersPlaceholder")}
            aria-label={t("searchOrdersPlaceholder")}
            className="w-56 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs"
          />
          <select
            name="status"
            defaultValue={status}
            aria-label={t("status")}
            className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs"
          >
            <option value="">{t("allStatuses")}</option>
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
          >
            {t("filter")}
          </button>
        </form>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white shadow-xs">
        <table className="min-w-full divide-y divide-zinc-200 text-sm">
          <thead>
            <tr className="text-left text-xs font-bold uppercase text-zinc-500">
              <th className="py-3 pr-4">{t("orderNumber")}</th>
              <th className="px-4 py-3">{t("customer")}</th>
              <th className="px-4 py-3">{t("amount")}</th>
              <th className="px-4 py-3">{t("status")}</th>
              <th className="px-4 py-3">{t("assignedTo")}</th>
              <th className="px-4 py-3">{t("updateStatus")}</th>
              <th className="py-3 pl-4">{t("view")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-zinc-500">
                  {t("noOrdersFound")}
                </td>
              </tr>
            ) : (
              filtered.map(({ order, customerEmail }) => (
                <tr key={order.id} className="align-middle">
                  <td className="py-3 pr-4 font-mono font-medium text-zinc-900">
                    <a
                      href={`/${locale}/admin/orders/${order.orderNumber}`}
                      className="text-sky-600 hover:underline"
                      data-testid="order-detail-link"
                    >
                      {order.orderNumber}
                    </a>
                  </td>
                  <td className="px-4 py-3 text-xs text-zinc-600">
                    {customerEmail ?? order.guestEmail ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    {formatMoney(order.totalInCents, order.currency as CurrencyCode, locale)}
                  </td>
                  <td className="px-4 py-3 capitalize">{order.status}</td>
                  <td className="px-4 py-3">
                    <form action={assignOrderAction} className="flex items-center gap-2">
                      <input type="hidden" name="orderId" value={order.id} />
                      <select
                        name="collaboratorId"
                        defaultValue={order.assignedToUserId ?? ""}
                        className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="">{t("unassigned")}</option>
                        {staffUsers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.email} ({s.role})
                          </option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="rounded bg-zinc-900 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        {t("assign")}
                      </button>
                    </form>
                  </td>
                  <td className="px-4 py-3">
                    <form action={updateOrderStatusAction} className="flex items-center gap-2">
                      <input type="hidden" name="orderId" value={order.id} />
                      <select
                        name="status"
                        defaultValue={order.status}
                        className="rounded border border-zinc-300 bg-white px-2 py-1 text-xs"
                      >
                        <option value="paid">paid</option>
                        <option value="fulfilled">fulfilled</option>
                        <option value="cancelled">cancelled</option>
                      </select>
                      <button
                        type="submit"
                        className="rounded border border-zinc-300 px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                      >
                        {t("updateStatus")}
                      </button>
                    </form>
                  </td>
                  <td className="py-3 pl-4">
                    <a
                      href={`/${locale}/admin/orders/${order.orderNumber}`}
                      className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                    >
                      {t("view")}
                    </a>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
