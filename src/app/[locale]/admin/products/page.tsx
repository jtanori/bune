import { withListBoundary } from "../_list-boundary";
import { PAGE_SIZE, pageNumber, paginationFooter, searchPattern } from "../_pagination";
import { products } from "@/infrastructure/db/schema";
import { and, eq, ilike, or } from "drizzle-orm";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { db } from "@/infrastructure/db/client";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { storePolicy } from "@/config/policy";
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
  searchParams: Promise<{ q?: string; type?: string; archived?: string; page?: string }>;
}

const PRODUCT_TYPES = ["physical", "digital", "booking", "service"] as const;

/**
 * Admin product list (ISS-117 DASH-P1-AC-03): search + filter by productType /
 * isArchived, per-variant stock summary with low-stock highlight, and links to
 * the edit screen. Admin-only (`catalog:manage`).
 */
async function AdminProductsPage({ params, searchParams }: AdminProductsPageProps) {
  const { locale } = await params;
  const query = await searchParams;
  const { q = "", type = "", archived = "" } = query;
  const page = pageNumber(query.page);

  const t = await getTranslations({ locale, namespace: "Admin" });
  const tCommon = await getTranslations({ locale, namespace: "common" });
  const threshold = storePolicy.inventory.lowStockThreshold;

  const needle = q.trim();
  const result = await db.query.products.findMany({
    where: and(
      type ? eq(products.productType, type) : undefined,
      archived === "1" || archived === "0" ? eq(products.isArchived, archived === "1") : undefined,
      needle
        ? or(
            ilike(products.title, searchPattern(needle)),
            ilike(products.slug, searchPattern(needle)),
          )
        : undefined,
    ),
    with: { variants: { with: { inventoryLevel: true } } },
    orderBy: (p, { desc }) => [desc(p.createdAt), desc(p.id)],
    limit: PAGE_SIZE + 1,
    offset: (page - 1) * PAGE_SIZE,
  });
  const filtered = result.slice(0, PAGE_SIZE);
  // State 2 vs state 6 needs a fact the paginated page cannot supply: whether the
  // store has *any* product. `filtered.length === 0` only says this page is
  // empty. One existence probe is cheaper than counting the catalog.
  const [anyProduct] = await db.select({ id: products.id }).from(products).limit(1);
  const storeIsEmpty = !anyProduct;
  const footer = await paginationFooter(
    locale,
    `/${locale}/admin/products`,
    query,
    page,
    result.length > PAGE_SIZE,
  );

  return (
    <AdminTemplate
      title={t("products")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link href={`/${locale}/admin/products/import`}>{t("importProducts")}</Link>
          </Button>
          <Button asChild variant="primary" size="sm">
            <Link href={`/${locale}/admin/products/new`}>+ {t("newProduct")}</Link>
          </Button>
        </div>
      }
      toolbar={
        <AdminFilterBar
          data-testid="products-filter"
          submitLabel={t("filter")}
          resetHref={`/${locale}/admin/products`}
          resetLabel={tCommon("resetFilters")}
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
        footer={footer}
        rowKey={(product) => product.id}
        emptyTitle={t("noProductsFound")}
        emptyDescription={
          // State 2 (filtered) vs state 6 (first product): "no products match"
          // and "this store has no products" need different words and different
          // next steps. The reset link is useless when nothing exists to reset.
          storeIsEmpty ? t("firstProductHint") : tCommon("resetFilters")
        }
        emptyAction={
          storeIsEmpty ? (
            <Button asChild variant="primary" size="sm">
              <Link href={`/${locale}/admin/products/new`} data-testid="first-product-cta">
                {t("firstProductCta")}
              </Link>
            </Button>
          ) : (
            // §5.4.1: a filtered-empty region that only describes the escape in
            // prose is a dead end. The description names it, so the link is it.
            <Button asChild variant="outline" size="sm">
              <Link href={`/${locale}/admin/products`} data-testid="products-reset-filters">
                {tCommon("resetFilters")}
              </Link>
            </Button>
          )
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

const AuthorizedList = withListBoundary(AdminProductsPage);

export default async function AuthorizedAdminProductsPage(
  props: Parameters<typeof AdminProductsPage>[0],
) {
  const { locale } = await props.params;
  const actor = await getCurrentUser();
  if (!actor || !can(actor.role, "catalog:manage")) redirect(`/${locale}/admin`);
  return <AuthorizedList {...props} />;
}
