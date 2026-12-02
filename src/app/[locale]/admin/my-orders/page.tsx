import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/modules/auth/service";
import { collaboratorService } from "@/modules/collaborators/service";
import { updateOrderStatusAction } from "@/app/actions/portal";

export default async function CollaboratorMyOrdersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const user = await getCurrentUser();
  const t = await getTranslations({ locale, namespace: "Collaborator" });

  if (!user) return null;

  const assignedOrders = await collaboratorService.getAssignedOrdersForCollaborator(user.id);

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs" data-testid="collaborator-orders">
      <h2 className="text-xl font-bold text-zinc-900">{t("myOrders")}</h2>
      <p className="mt-1 text-xs text-zinc-500">{t("ordersSubtitle")}</p>

      {assignedOrders.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-500">{t("noAssignedOrders")}</p>
      ) : (
        <div className="mt-6 space-y-4">
          {assignedOrders.map((ord) => (
            <div key={ord.id} className="rounded-lg border border-zinc-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="font-mono text-sm font-bold text-zinc-900">{ord.orderNumber}</p>
                  <p className="text-xs text-zinc-600">
                    {ord.customerName} · {ord.shippingCity}, {ord.shippingCountry}
                  </p>
                </div>
                <form action={updateOrderStatusAction} className="flex items-center gap-2">
                  <input type="hidden" name="orderId" value={ord.id} />
                  <select
                    name="status"
                    defaultValue={ord.status}
                    className="rounded border border-zinc-300 bg-white px-2.5 py-1 text-xs"
                  >
                    <option value="paid">paid</option>
                    <option value="fulfilled">fulfilled</option>
                  </select>
                  <button
                    type="submit"
                    className="rounded bg-zinc-900 px-3 py-1 text-xs font-semibold text-white"
                  >
                    {t("markFulfilled")}
                  </button>
                </form>
              </div>
              <ul className="mt-3 divide-y divide-zinc-100 border-t border-zinc-100 pt-2 text-xs text-zinc-600">
                {ord.items.map((item) => (
                  <li key={item.id} className="py-1 flex justify-between">
                    <span>{item.productTitle} ({item.variantName})</span>
                    <span className="font-mono">SKU: {item.sku} × {item.quantity}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
