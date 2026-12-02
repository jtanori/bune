import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import {
  products,
  productVariants,
  inventoryLevels,
  orders,
  jobs,
  bookings,
} from "@/infrastructure/db/schema";
import { eq, desc } from "drizzle-orm";
import { getCurrentUser } from "@/modules/auth/service";
import { collaboratorService } from "@/modules/collaborators/service";
import { adjustInventoryAction } from "@/app/actions/commerce";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";

export default async function AdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const user = await getCurrentUser();
  const tAdmin = await getTranslations({ locale, namespace: "Admin" });
  const tCollab = await getTranslations({ locale, namespace: "Collaborator" });

  if (!user) return null;

  // COLLABORATOR OPERATIONAL VIEW (Zero revenue figures)
  if (user.role === "collaborator") {
    const profile = await collaboratorService.ensureCollaboratorProfile(user.id);
    const assignedOrders = await collaboratorService.getAssignedOrdersForCollaborator(user.id);
    const mySessions = await collaboratorService.getCollaboratorSessions(user.id);

    return (
      <div className="space-y-8" data-testid="collaborator-dashboard">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
            <p className="text-xs font-bold uppercase text-zinc-500">{tCollab("mySessions")}</p>
            <p className="mt-2 text-3xl font-extrabold text-zinc-900">{mySessions.length}</p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
            <p className="text-xs font-bold uppercase text-zinc-500">{tCollab("myOrders")}</p>
            <p className="mt-2 text-3xl font-extrabold text-zinc-900">{assignedOrders.length}</p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
            <p className="text-xs font-bold uppercase text-zinc-500">{tCollab("acceptingBookings")}</p>
            <p className="mt-2 text-lg font-bold text-emerald-700">
              {profile.isAcceptingBookings ? "Active" : "Paused"} ({profile.timezone})
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
          <Link
            href={`/${locale}/admin/my-calendar`}
            className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs hover:border-zinc-900"
          >
            <h2 className="text-base font-bold text-zinc-900">{tCollab("myCalendar")} →</h2>
            <p className="mt-1 text-xs text-zinc-600">{tCollab("calendarSubtitle")}</p>
          </Link>
          <Link
            href={`/${locale}/admin/my-orders`}
            className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs hover:border-zinc-900"
          >
            <h2 className="text-base font-bold text-zinc-900">{tCollab("myOrders")} →</h2>
            <p className="mt-1 text-xs text-zinc-600">{tCollab("ordersSubtitle")}</p>
          </Link>
        </div>
      </div>
    );
  }

  // ADMIN FULL BACKOFFICE VIEW
  const allVariants = await db.select().from(productVariants);
  const allProducts = await db.select().from(products);
  const allInventory = await db.select().from(inventoryLevels);
  const recentOrders = await db.select().from(orders).orderBy(desc(orders.createdAt)).limit(20);
  const allJobs = await db.select().from(jobs);
  const allBookings = await db.select().from(bookings);

  const inventoryRows = allVariants.map((v) => {
    const prod = allProducts.find((p) => p.id === v.productId);
    const inv = allInventory.find((i) => i.variantId === v.id);
    return {
      variantId: v.id,
      productTitle: prod?.title ?? "Product",
      variantName: v.name,
      sku: v.sku,
      totalStock: inv?.totalStock ?? 0,
      reservedStock: inv?.reservedStock ?? 0,
      availableStock: inv?.availableStock ?? 0,
    };
  });

  const pendingJobsCount = allJobs.filter((j) => j.status === "pending").length;

  return (
    <div className="space-y-10">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-bold uppercase text-zinc-500">{tAdmin("orders")}</p>
          <p className="mt-2 text-2xl font-extrabold text-zinc-900">{recentOrders.length}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-bold uppercase text-zinc-500">{tAdmin("products")}</p>
          <p className="mt-2 text-2xl font-extrabold text-zinc-900">{allProducts.length}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-bold uppercase text-zinc-500">{tAdmin("allBookings")}</p>
          <p className="mt-2 text-2xl font-extrabold text-zinc-900">{allBookings.length}</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-bold uppercase text-zinc-500">{tAdmin("pendingJobs")}</p>
          <p className="mt-2 text-2xl font-extrabold text-zinc-900">{pendingJobsCount}</p>
        </div>
      </div>

      {/* Inventory Management Table */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
        <h2 className="text-lg font-bold text-zinc-900">{tAdmin("inventory")}</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead>
              <tr className="text-left text-xs font-bold uppercase text-zinc-500">
                <th className="py-3 pr-4">{tAdmin("products")}</th>
                <th className="px-4 py-3">SKU</th>
                <th className="px-4 py-3">{tAdmin("totalStock")}</th>
                <th className="px-4 py-3">{tAdmin("reservedStock")}</th>
                <th className="px-4 py-3">{tAdmin("availableStock")}</th>
                <th className="py-3 pl-4">{tAdmin("adjustStock")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {inventoryRows.map((row) => (
                <tr key={row.variantId}>
                  <td className="py-3 pr-4 font-medium text-zinc-900">
                    {row.productTitle} — <span className="text-zinc-500">{row.variantName}</span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-zinc-600">{row.sku}</td>
                  <td className="px-4 py-3">{row.totalStock}</td>
                  <td className="px-4 py-3">{row.reservedStock}</td>
                  <td className="px-4 py-3 font-bold text-emerald-700">{row.availableStock}</td>
                  <td className="py-3 pl-4">
                    <form action={adjustInventoryAction} className="flex items-center gap-2">
                      <input type="hidden" name="variantId" value={row.variantId} />
                      <input
                        type="number"
                        name="delta"
                        defaultValue={5}
                        className="w-20 rounded border border-zinc-300 px-2 py-1 text-xs"
                      />
                      <button
                        type="submit"
                        className="rounded bg-zinc-900 px-3 py-1 text-xs font-semibold text-white hover:bg-zinc-800"
                      >
                        {tAdmin("adjustStock")}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Orders */}
      <section className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-zinc-900">{tAdmin("orders")}</h2>
          <Link href={`/${locale}/admin/orders`} className="text-xs font-semibold text-zinc-900 hover:underline">
            Manage & Assign →
          </Link>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-sm">
            <thead>
              <tr className="text-left text-xs font-bold uppercase text-zinc-500">
                <th className="py-3 pr-4">{tAdmin("orderNumber")}</th>
                <th className="px-4 py-3">{tAdmin("amount")}</th>
                <th className="px-4 py-3">{tAdmin("status")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {recentOrders.map((ord) => (
                <tr key={ord.id}>
                  <td className="py-3 pr-4 font-mono font-medium text-zinc-900">{ord.orderNumber}</td>
                  <td className="px-4 py-3">
                    {formatMoney(ord.totalInCents, ord.currency as CurrencyCode, locale)}
                  </td>
                  <td className="px-4 py-3 capitalize">{ord.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
