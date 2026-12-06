import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { db } from "@/infrastructure/db/client";
import { productVariants } from "@/infrastructure/db/schema";
import { adjustInventoryAction } from "@/app/actions/commerce";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function AdminInventoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  const { locale } = await params;
  const { error } = await searchParams;
  const user = await getCurrentUser();
  if (!user || !can(user.role, "inventory:manage")) {
    redirect(`/${locale}/login`);
  }
  const t = await getTranslations("Admin");

  const variants = await db.query.productVariants.findMany({
    with: {
      product: true,
      inventoryLevel: true,
    },
    orderBy: (v, { asc }) => [asc(v.sku)],
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/admin" className="text-xs font-semibold text-sky-600 hover:underline">
            ← Back to Dashboard
          </Link>
          <h1 className="text-2xl font-extrabold text-slate-900 mt-1">{t("inventory")}</h1>
        </div>
      </div>

      {error && (
        <p
          data-testid="inventory-error"
          className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
        >
          {error === "invalid_adjustment"
            ? "That adjustment was not a number. Stock was not changed."
            : error === "unknown_variant"
              ? "That variant has no inventory record, so nothing was adjusted."
              : "The adjustment could not be applied."}
        </p>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50">
            <tr>
              <th className="px-6 py-3 text-left font-semibold text-slate-700">SKU</th>
              <th className="px-6 py-3 text-left font-semibold text-slate-700">Product</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">{t("totalStock")}</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">{t("reservedStock")}</th>
              <th className="px-6 py-3 text-right font-semibold text-slate-700">{t("availableStock")}</th>
              <th className="px-6 py-3 text-center font-semibold text-slate-700">{t("adjustStock")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {variants.map((variant) => (
              <tr key={variant.id} className="hover:bg-slate-50">
                <td className="px-6 py-4 font-mono font-bold text-slate-900">{variant.sku}</td>
                <td className="px-6 py-4 text-slate-600">
                  {variant.product.title} ({variant.name})
                </td>
                <td className="px-6 py-4 text-right font-semibold text-slate-900">
                  {variant.inventoryLevel?.totalStock ?? 0}
                </td>
                <td className="px-6 py-4 text-right font-semibold text-amber-600">
                  {variant.inventoryLevel?.reservedStock ?? 0}
                </td>
                <td className="px-6 py-4 text-right font-semibold text-green-600">
                  {variant.inventoryLevel?.availableStock ?? 0}
                </td>
                <td className="px-6 py-4 text-center">
                  <form action={adjustInventoryAction} className="inline-flex space-x-1">
                    <input type="hidden" name="variantId" value={variant.id} />
                    <input type="hidden" name="locale" value={locale} />
                    <button
                      type="submit"
                      name="adjustment"
                      value="10"
                      className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs font-bold"
                    >
                      +10
                    </button>
                    <button
                      type="submit"
                      name="adjustment"
                      value="-10"
                      className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded text-xs font-bold"
                    >
                      -10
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
