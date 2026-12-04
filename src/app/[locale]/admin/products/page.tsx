import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { storeConfig } from "@/config/store.config";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";

export const dynamic = "force-dynamic";

interface AdminProductsPageProps {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; type?: string; archived?: string }>;
}

const PRODUCT_TYPES = ["physical", "digital", "booking", "service"] as const;

/**
 * Admin product list (ISS-117 DASH-P1-AC-03): search + filter by productType /
 * isArchived, per-variant stock summary with low-stock highlight, and links to
 * the edit screen. Admin-only (`catalog:manage`).
 */
export default async function AdminProductsPage({ params, searchParams }: AdminProductsPageProps) {
  const { locale } = await params;
  const { q = "", type = "", archived = "" } = await searchParams;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "catalog:manage")) {
    redirect(`/${locale}/admin`);
  }

  const t = await getTranslations({ locale, namespace: "Admin" });
  const threshold = storeConfig.inventory.lowStockThreshold;

  const allProducts = await db.query.products.findMany({
    with: {
      variants: { with: { inventoryLevel: true } },
    },
    orderBy: (p, { desc }) => [desc(p.createdAt)],
  });

  const needle = q.trim().toLowerCase();
  const filtered = allProducts.filter((product) => {
    if (type && product.productType !== type) return false;
    if (archived === "1" && !product.isArchived) return false;
    if (archived === "0" && product.isArchived) return false;
    if (needle && !`${product.title} ${product.slug}`.toLowerCase().includes(needle)) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold text-slate-900">{t("products")}</h1>
        <a
          href={`/${locale}/admin/products/new`}
          className="rounded-md bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800"
        >
          + {t("newProduct")}
        </a>
      </div>

      <form
        method="GET"
        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        data-testid="products-filter"
      >
        <input
          type="search"
          name="q"
          defaultValue={q}
          placeholder={t("searchProductsPlaceholder")}
          aria-label={t("searchProductsPlaceholder")}
          className="w-56 rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs"
        />
        <select
          name="type"
          defaultValue={type}
          aria-label={t("productType")}
          className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs"
        >
          <option value="">{t("allTypes")}</option>
          {PRODUCT_TYPES.map((pt) => (
            <option key={pt} value={pt}>
              {pt}
            </option>
          ))}
        </select>
        <select
          name="archived"
          defaultValue={archived}
          aria-label={t("archiveStatus")}
          className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-xs"
        >
          <option value="">{t("allProducts")}</option>
          <option value="0">{t("activeOnly")}</option>
          <option value="1">{t("archivedOnly")}</option>
        </select>
        <button
          type="submit"
          className="rounded-md bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-zinc-800"
        >
          {t("filter")}
        </button>
      </form>

      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
            <tr>
              <th className="px-5 py-3">{t("product")}</th>
              <th className="px-5 py-3">{t("productType")}</th>
              <th className="px-5 py-3 text-right">{t("variants")}</th>
              <th className="px-5 py-3 text-right">{t("stockSummary")}</th>
              <th className="px-5 py-3">{t("status")}</th>
              <th className="px-5 py-3 text-right">{t("actions")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-500">
                  {t("noProductsFound")}
                </td>
              </tr>
            ) : (
              filtered.map((product) => {
                const variants = product.variants ?? [];
                const totalAvailable = variants.reduce(
                  (sum, v) => sum + (v.inventoryLevel?.availableStock ?? 0),
                  0,
                );
                const lowStock = variants.some(
                  (v) => (v.inventoryLevel?.availableStock ?? 0) <= threshold,
                );
                const firstVariant = variants[0];
                return (
                  <tr key={product.id} className="align-middle">
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{product.title}</div>
                      <div className="font-mono text-[11px] text-slate-400">{product.slug}</div>
                    </td>
                    <td className="px-5 py-3 text-xs capitalize text-slate-600">
                      {product.productType}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-600">{variants.length}</td>
                    <td className="px-5 py-3 text-right">
                      {firstVariant && (
                        <span className="mr-2 text-xs text-slate-500">
                          {formatMoney(firstVariant.priceInCents, firstVariant.currency as CurrencyCode, locale)}
                        </span>
                      )}
                      <span
                        className={`inline-flex min-w-[2rem] justify-center rounded-full px-2 py-0.5 text-xs font-bold ${
                          lowStock ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700"
                        }`}
                        data-testid="stock-badge"
                      >
                        {totalAvailable}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      {product.isArchived ? (
                        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-500">
                          {t("archived")}
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-700">
                          {t("active")}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3 text-right">
                      <a
                        href={`/${locale}/admin/products/${product.id}/edit`}
                        className="rounded-md border border-zinc-300 px-2.5 py-1 text-xs font-semibold text-zinc-800 hover:bg-zinc-50"
                        data-testid="edit-product-link"
                      >
                        {t("edit")}
                      </a>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
