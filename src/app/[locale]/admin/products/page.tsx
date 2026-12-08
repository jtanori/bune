import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { db } from "@/infrastructure/db/client";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { storeConfig } from "@/config/store.config";
import { formatMoney } from "@/modules/pricing/calculator";
import { CurrencyCode } from "@/modules/pricing/types";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminFilterBar } from "@/components/surfaces/admin/admin-filter-bar";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";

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
  const tCommon = await getTranslations({ locale, namespace: "common" });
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
    <AdminTemplate
      title={t("products")}
      actions={
        <Button asChild variant="primary" size="sm">
          <Link href={`/${locale}/admin/products/new`}>+ {t("newProduct")}</Link>
        </Button>
      }
      toolbar={
        <AdminFilterBar
          data-testid="products-filter"
          submitLabel={t("filter")}
          controls={[
            {
              kind: "search",
              name: "q",
              label: t("searchProductsPlaceholder"),
              placeholder: t("searchProductsPlaceholder"),
              defaultValue: q,
            },
            {
              kind: "select",
              name: "type",
              label: t("productType"),
              defaultValue: type,
              options: [
                { value: "", label: t("allTypes") },
                ...PRODUCT_TYPES.map((pt) => ({ value: pt, label: pt })),
              ],
            },
            {
              kind: "select",
              name: "archived",
              label: t("archiveStatus"),
              defaultValue: archived,
              options: [
                { value: "", label: t("allProducts") },
                { value: "0", label: t("activeOnly") },
                { value: "1", label: t("archivedOnly") },
              ],
            },
          ]}
        />
      }
    >
      <AdminDataTable
        caption={t("products")}
        columns={[
          { id: "product", header: t("product") },
          { id: "productType", header: t("productType") },
          { id: "variants", header: t("variants"), align: "end" },
          { id: "stock", header: t("stockSummary"), align: "end" },
          { id: "status", header: t("status") },
          { id: "actions", header: t("actions"), align: "end" },
        ]}
        rows={filtered}
        rowKey={(product) => product.id}
        emptyTitle={t("noProductsFound")}
        emptyDescription={
          // State 2 (filtered) vs state 6 (first product): "no products match"
          // and "this store has no products" need different words and different
          // next steps. The reset link is useless when nothing exists to reset.
          filtered.length === 0 && allProducts.length === 0
            ? t("firstProductHint")
            : tCommon("resetFilters")
        }
        emptyAction={
          filtered.length === 0 && allProducts.length === 0 ? (
            <Button asChild variant="primary" size="sm">
              <Link href={`/${locale}/admin/products/new`} data-testid="first-product-cta">
                {t("firstProductCta")}
              </Link>
            </Button>
          ) : undefined
        }
        renderRow={(product) => {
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
            <TableRow className="align-middle">
              <TableCell>
                <div className="font-medium text-fg-default">{product.title}</div>
                <div className="font-mono text-2xs text-fg-subtle">{product.slug}</div>
              </TableCell>
              <TableCell className="text-xs capitalize text-fg-muted">
                {product.productType}
              </TableCell>
              <TableCell className="text-end text-fg-muted">{variants.length}</TableCell>
              <TableCell className="text-end">
                {firstVariant ? (
                  <span className="mr-2 text-xs text-fg-muted">
                    {formatMoney(
                      firstVariant.priceInCents,
                      firstVariant.currency as CurrencyCode,
                      locale,
                    )}
                  </span>
                ) : null}
                <AdminStatusBadge
                  status={lowStock ? "low_stock" : "in_stock"}
                  tone={lowStock ? "danger" : "success"}
                  label={String(totalAvailable)}
                  data-testid="stock-badge"
                />
              </TableCell>
              <TableCell>
                <AdminStatusBadge
                  status={product.isArchived ? "archived" : "active"}
                  label={product.isArchived ? t("archived") : t("active")}
                />
              </TableCell>
              <TableCell className="text-end">
                <Button asChild size="sm" variant="outline">
                  <Link
                    href={`/${locale}/admin/products/${product.id}/edit`}
                    data-testid="edit-product-link"
                  >
                    {t("edit")}
                  </Link>
                </Button>
              </TableCell>
            </TableRow>
          );
        }}
      />
    </AdminTemplate>
  );
}
