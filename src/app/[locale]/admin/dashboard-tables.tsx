import Link from "next/link";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableCell, TableRow } from "@/components/ui/table";

/**
 * Dashboard tables (ISS-203 AC-07: the page stays a route, not a layout file).
 *
 * Both components are server components fed by the route: it owns the query,
 * the lowered `availableStock` comparison, and the server actions. Extracted
 * from `admin/page.tsx` verbatim so the dashboard keeps one KPI row plus two
 * tables without crossing the 250-line ceiling.
 */

export interface DashboardInventoryRow {
  variantId: string;
  productTitle: string;
  variantName: string;
  sku: string;
  totalStock: number;
  reservedStock: number;
  availableStock: number;
}

export function DashboardInventoryTable({
  rows,
  locale,
  labels,
  lowStockThreshold,
  adjustAction,
}: {
  rows: readonly DashboardInventoryRow[];
  locale: string;
  labels: {
    caption: string;
    product: string;
    sku: string;
    total: string;
    reserved: string;
    available: string;
    adjust: string;
    empty: string;
  };
  lowStockThreshold: number;
  adjustAction: (formData: FormData) => void | Promise<void>;
}) {
  return (
    <AdminDataTable
      caption={labels.caption}
      columns={[
        { id: "product", header: labels.product },
        { id: "sku", header: labels.sku },
        { id: "total", header: labels.total, align: "end" },
        { id: "reserved", header: labels.reserved, align: "end" },
        { id: "available", header: labels.available, align: "end" },
        { id: "adjust", header: labels.adjust, align: "end" },
      ]}
      rows={rows}
      rowKey={(row) => row.variantId}
      emptyTitle={labels.empty}
      renderRow={(row) => {
        const isLow = row.availableStock <= lowStockThreshold;
        return (
          <TableRow data-state={isLow ? "warning" : undefined}>
            <TableCell>
              <span className="font-medium text-fg-default">{row.productTitle}</span>
              <span className="text-fg-muted"> — {row.variantName}</span>
            </TableCell>
            <TableCell className="font-mono text-xs text-fg-muted">{row.sku}</TableCell>
            <TableCell className="text-end">{row.totalStock}</TableCell>
            <TableCell className="text-end">{row.reservedStock}</TableCell>
            <TableCell className="text-end">
              <Badge tone={isLow ? "danger" : "success"} size="sm">
                {row.availableStock}
              </Badge>
            </TableCell>
            <TableCell>
              <form action={adjustAction} className="flex items-center justify-end gap-2">
                <input type="hidden" name="variantId" value={row.variantId} />
                <input type="hidden" name="locale" value={locale} />
                <Input
                  type="number"
                  // Must match the field the action reads. The inventory page
                  // already used "adjustment"; this form said "delta", so every
                  // dashboard adjust threw instead of adjusting (C-01).
                  name="adjustment"
                  size="sm"
                  defaultValue={5}
                  aria-label={labels.adjust}
                  className="w-20"
                />
                <Button type="submit" size="sm" variant="primary">
                  {labels.adjust}
                </Button>
              </form>
            </TableCell>
          </TableRow>
        );
      }}
    />
  );
}

export interface DashboardOrderRow {
  id: string;
  orderNumber: string;
  status: string;
  /** Pre-formatted by the route: the route owns locale + currency. */
  total: string;
}

export function DashboardRecentOrdersTable({
  rows,
  locale,
  labels,
}: {
  rows: readonly DashboardOrderRow[];
  locale: string;
  labels: { caption: string; orderNumber: string; amount: string; status: string; empty: string };
}) {
  return (
    <AdminDataTable
      caption={labels.caption}
      columns={[
        { id: "orderNumber", header: labels.orderNumber },
        { id: "amount", header: labels.amount, align: "end" },
        { id: "status", header: labels.status },
      ]}
      rows={rows}
      rowKey={(order) => order.id}
      emptyTitle={labels.empty}
      renderRow={(order) => (
        <TableRow>
          <TableCell className="font-mono font-medium">
            <Link
              href={`/${locale}/admin/orders/${order.orderNumber}`}
              className="text-fg-link underline-offset-2 hover:text-fg-link-hover hover:underline"
            >
              {order.orderNumber}
            </Link>
          </TableCell>
          <TableCell className="text-end tabular-nums">{order.total}</TableCell>
          <TableCell>
            <AdminStatusBadge status={order.status} />
          </TableCell>
        </TableRow>
      )}
    />
  );
}
