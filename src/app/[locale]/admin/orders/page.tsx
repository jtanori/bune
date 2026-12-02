import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { orders, users } from "@/infrastructure/db/schema";
import { desc, inArray } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { assignOrderAction, updateOrderStatusAction } from "@/app/actions/portal";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";

export default async function AdminOrdersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "orders:view_all")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const allOrders = await db.select().from(orders).orderBy(desc(orders.createdAt));
  const staffUsers = await db
    .select()
    .from(users)
    .where(inArray(users.role, ["collaborator" as any, "admin" as any]));

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
      <h2 className="text-xl font-bold text-zinc-900">{t("orders")}</h2>
      <div className="mt-6 overflow-x-auto">
        <table className="min-w-full divide-y divide-zinc-200 text-sm">
          <thead>
            <tr className="text-left text-xs font-bold uppercase text-zinc-500">
              <th className="py-3 pr-4">{t("orderNumber")}</th>
              <th className="px-4 py-3">{t("amount")}</th>
              <th className="px-4 py-3">{t("status")}</th>
              <th className="px-4 py-3">{t("assignedTo")}</th>
              <th className="py-3 pl-4">{t("updateStatus")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {allOrders.map((ord) => (
              <tr key={ord.id}>
                <td className="py-3 pr-4 font-mono font-medium text-zinc-900">{ord.orderNumber}</td>
                <td className="px-4 py-3">
                  {formatMoney(ord.totalInCents, ord.currency as CurrencyCode, locale)}
                </td>
                <td className="px-4 py-3 capitalize">{ord.status}</td>
                <td className="px-4 py-3">
                  <form action={assignOrderAction} className="flex items-center gap-2">
                    <input type="hidden" name="orderId" value={ord.id} />
                    <select
                      name="collaboratorId"
                      defaultValue={ord.assignedToUserId ?? ""}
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
                <td className="py-3 pl-4">
                  <form action={updateOrderStatusAction} className="flex items-center gap-2">
                    <input type="hidden" name="orderId" value={ord.id} />
                    <select
                      name="status"
                      defaultValue={ord.status}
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
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
