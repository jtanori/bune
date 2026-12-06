import { getTranslations } from "next-intl/server";
import { db } from "@/infrastructure/db/client";
import { productVariants } from "@/infrastructure/db/schema";
import { adjustInventoryAction } from "@/app/actions/commerce";
import { getCurrentUser } from "@/modules/auth/service";
import { can } from "@/modules/auth/permissions";
import { redirect } from "next/navigation";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TableCell, TableRow } from "@/components/ui/table";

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
    <AdminTemplate
      title={t("inventory")}
      breadcrumbs={[{ label: t("dashboard"), href: `/${locale}/admin` }, { label: t("inventory") }]}
    >
      {error && (
        <Alert tone="warning" live="assertive" data-testid="inventory-error">
          {error === "invalid_adjustment"
            ? "That adjustment was not a number. Stock was not changed."
            : error === "unknown_variant"
              ? "That variant has no inventory record, so nothing was adjusted."
              : "The adjustment could not be applied."}
        </Alert>
      )}

      <AdminDataTable
        caption={t("inventory")}
        columns={[
          { id: "sku", header: "SKU" },
          { id: "product", header: t("products") },
          { id: "total", header: t("totalStock"), align: "end" },
          { id: "reserved", header: t("reservedStock"), align: "end" },
          { id: "available", header: t("availableStock"), align: "end" },
          { id: "adjust", header: t("adjustStock"), align: "center" },
        ]}
        rows={variants}
        rowKey={(variant) => variant.id}
        emptyTitle={t("noProductsFound")}
        renderRow={(variant) => (
          <TableRow className="hover:bg-surface-hover">
            <TableCell className="font-mono font-semibold">{variant.sku}</TableCell>
            <TableCell className="text-fg-muted">
              {variant.product.title} ({variant.name})
            </TableCell>
            <TableCell className="text-end font-semibold">
              {variant.inventoryLevel?.totalStock ?? 0}
            </TableCell>
            <TableCell className="text-end font-semibold">
              <AdminStatusBadge
                status="reserved"
                tone={(variant.inventoryLevel?.reservedStock ?? 0) > 0 ? "warning" : "neutral"}
                label={String(variant.inventoryLevel?.reservedStock ?? 0)}
              />
            </TableCell>
            <TableCell className="text-end font-semibold">
              <AdminStatusBadge
                status="available"
                tone="success"
                label={String(variant.inventoryLevel?.availableStock ?? 0)}
              />
            </TableCell>
            <TableCell className="text-center">
              <form action={adjustInventoryAction} className="inline-flex gap-1">
                <input type="hidden" name="variantId" value={variant.id} />
                <input type="hidden" name="locale" value={locale} />
                <Button type="submit" name="adjustment" value="10" size="sm" variant="secondary">
                  +10
                </Button>
                <Button type="submit" name="adjustment" value="-10" size="sm" variant="secondary">
                  -10
                </Button>
              </form>
            </TableCell>
          </TableRow>
        )}
      />
    </AdminTemplate>
  );
}
