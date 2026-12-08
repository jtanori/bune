import * as React from "react";
import { cn } from "@/lib/cn";
import { Table, TableBody, TableHead } from "@/components/ui/table";
import { AdminEmptyState } from "./admin-empty-state";

/**
 * AdminDataTable — the stable table contract for every admin list.
 *
 * Contract: DESIGN-SYSTEM-SPEC.md §5.6 (`AdminDataTable`: column defs, sorting,
 * selection, bulk actions, empty, pagination) and ISS-203 AC-02 ("every list has
 * empty/loading/error, pagination, and a stable table contract").
 *
 * The component owns structure only:
 * - a semantic `Table` with an accessible name (`caption` or `aria-label`);
 * - a header row built from `columns` (label + `align`), with `aria-sort`
 *   forwarded when a column is sortable;
 * - one row per `rowKey` item, rendered by the caller's `renderRow`;
 * - an empty region that spans the table (never a blank `<tbody>`);
 * - a footer region for the route-supplied pagination control.
 *
 * Deliberately *not* here: data, filtering, sorting logic, selection state, and
 * mutation. Those stay in the route; this table is a server component and its
 * rows are caller markup. Sorting is exposed as `sort` metadata so a route can
 * render a link in the header without the table owning the query.
 */

export interface AdminDataTableColumn {
  /** Stable key; also the React key for the cell. */
  id: string;
  header: React.ReactNode;
  align?: "start" | "end" | "center";
  /** Present only when the route owns the sort link for this column. */
  sort?: "ascending" | "descending" | "none";
  className?: string;
}

export interface AdminDataTableProps<Row> {
  /** Accessible name; rendered as a visible caption unless `captionHidden`. */
  caption: string;
  captionHidden?: boolean;
  columns: readonly AdminDataTableColumn[];
  rows: readonly Row[];
  rowKey: (row: Row) => string;
  renderRow: (row: Row) => React.ReactNode;
  /** Route-supplied empty region copy and action. */
  emptyTitle?: string;
  emptyDescription?: React.ReactNode;
  emptyAction?: React.ReactNode;
  /** Pagination / row-count footer, supplied by the route. */
  footer?: React.ReactNode;
  className?: string;
  "data-testid"?: string;
}

const alignClass: Record<NonNullable<AdminDataTableColumn["align"]>, string> = {
  // Logical, not physical: the admin UI ships an Arabic locale, and
  // `text-left`/`text-right` would keep numeric columns on the wrong edge.
  start: "text-start",
  end: "text-end",
  center: "text-center",
};

export function AdminDataTable<Row>({
  caption,
  captionHidden = true,
  columns,
  rows,
  rowKey,
  renderRow,
  emptyTitle,
  emptyDescription,
  emptyAction,
  footer,
  className,
  "data-testid": testId,
}: AdminDataTableProps<Row>) {
  return (
    <section
      data-slot="admin-data-table"
      data-state={rows.length === 0 ? "empty" : "ready"}
      className={cn("flex flex-col gap-3", className)}
      data-testid={testId}
    >
      <Table
        caption={captionHidden ? undefined : caption}
        aria-label={captionHidden ? caption : undefined}
        className="text-sm"
      >
        <TableHead>
          <tr>
            {columns.map((column) => (
              <th
                key={column.id}
                scope="col"
                aria-sort={column.sort}
                data-slot="table-header-cell"
                className={cn(
                  "px-table-x py-table-y text-xs font-semibold uppercase tracking-wide text-fg-muted",
                  alignClass[column.align ?? "start"],
                  column.className,
                )}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </TableHead>
        <TableBody>
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="p-0">
                <AdminEmptyState
                  title={emptyTitle ?? caption}
                  description={emptyDescription}
                  action={emptyAction}
                  className="m-card border-0 bg-surface-card"
                />
              </td>
            </tr>
          ) : (
            rows.map((row) => <React.Fragment key={rowKey(row)}>{renderRow(row)}</React.Fragment>)
          )}
        </TableBody>
      </Table>
      {footer ? (
        <div
          data-slot="admin-data-table-footer"
          className="flex flex-wrap items-center justify-between gap-inline"
        >
          {footer}
        </div>
      ) : null}
    </section>
  );
}
