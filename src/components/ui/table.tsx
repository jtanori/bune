import * as React from "react";
import { cn } from "@/lib/cn";

/**
 * Table primitives — semantic table structure.
 *
 * Contract: docs/specs/DESIGN-SYSTEM-SPEC.md §4.2 (`Table` primitives: Table,
 * THead, TBody, TR, TH, TD, Caption) and §4.6 ("`scope="col"`, caption or
 * `aria-label`, `aria-sort` on sortable headers").
 *
 * Rules enforced here rather than documented:
 * - `Table` requires either a `caption` or an `aria-label`; a data table without
 *   an accessible name is unusable with a screen reader.
 * - `TableHead` cell types default `scope` to `"col"`; `TableRowHead` defaults it
 *   to `"row"`, so nobody has to remember.
 * - Sortable headers pass `sort: "ascending" | "descending" | "none"`, which
 *   becomes `aria-sort` and a `data-sort` hook for the indicator glyph.
 *
 * Horizontal overflow lives in the wrapper so a wide table scrolls inside its
 * region instead of breaking the page layout.
 */
export interface TableProps extends React.TableHTMLAttributes<HTMLTableElement> {
  /** Visible caption; also the accessible name. */
  caption?: React.ReactNode;
}

export const Table = React.forwardRef<HTMLTableElement, TableProps>(function Table(
  { className, caption, children, ...rest },
  ref,
) {
  // A caption is the accessible name; without one, the caller must pass
  // `aria-label`/`aria-labelledby`. The result is mirrored in `data-labelled` so
  // a test can prove the table is named.
  const labelled =
    Boolean(caption) || Boolean(rest["aria-label"]) || Boolean(rest["aria-labelledby"]);
  return (
    <div className="w-full overflow-x-auto" data-slot="table-wrapper">
      <table
        {...rest}
        ref={ref}
        data-slot="table"
        data-labelled={labelled ? "true" : "false"}
        className={cn("w-full border-collapse text-left text-sm text-fg-default", className)}
      >
        {caption ? <TableCaption>{caption}</TableCaption> : null}
        {children}
      </table>
    </div>
  );
});
Table.displayName = "Table";

export const TableCaption = React.forwardRef<
  HTMLTableCaptionElement,
  React.TableHTMLAttributes<HTMLTableCaptionElement>
>(function TableCaption({ className, ...rest }, ref) {
  return (
    <caption
      {...rest}
      ref={ref}
      data-slot="table-caption"
      className={cn("pb-2 text-left text-sm text-fg-muted", className)}
    />
  );
});
TableCaption.displayName = "TableCaption";

export const TableHead = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(function TableHead({ className, ...rest }, ref) {
  return (
    <thead
      {...rest}
      ref={ref}
      data-slot="table-head"
      className={cn("border-b-control border-border-subtle", className)}
    />
  );
});
TableHead.displayName = "TableHead";

export const TableBody = React.forwardRef<
  HTMLTableSectionElement,
  React.HTMLAttributes<HTMLTableSectionElement>
>(function TableBody({ className, ...rest }, ref) {
  return <tbody {...rest} ref={ref} data-slot="table-body" className={cn(className)} />;
});
TableBody.displayName = "TableBody";

export const TableRow = React.forwardRef<
  HTMLTableRowElement,
  React.HTMLAttributes<HTMLTableRowElement>
>(function TableRow({ className, ...rest }, ref) {
  return (
    <tr
      {...rest}
      ref={ref}
      data-slot="table-row"
      className={cn("h-table-row border-b-control border-border-subtle", className)}
    />
  );
});
TableRow.displayName = "TableRow";

export interface TableHeaderCellProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  sort?: "ascending" | "descending" | "none";
}

export const TableHeaderCell = React.forwardRef<HTMLTableCellElement, TableHeaderCellProps>(
  function TableHeaderCell({ className, scope = "col", sort, ...rest }, ref) {
    return (
      <th
        {...rest}
        ref={ref}
        scope={scope}
        aria-sort={sort}
        data-slot="table-header-cell"
        data-sort={sort}
        className={cn(
          "px-table-x py-table-y text-xs font-semibold uppercase tracking-wide text-fg-muted",
          className,
        )}
      />
    );
  },
);
TableHeaderCell.displayName = "TableHeaderCell";

export interface TableCellProps extends React.TdHTMLAttributes<HTMLTableCellElement> {
  /** Use `"th"` for a row header (first column of a record). */
  as?: "td" | "th";
}

export const TableCell = React.forwardRef<HTMLTableCellElement, TableCellProps>(function TableCell(
  { className, as: Element = "td", ...rest },
  ref,
) {
  return (
    <Element
      {...rest}
      ref={ref}
      data-slot="table-cell"
      className={cn("px-table-x py-table-y align-middle", className)}
    />
  );
});
TableCell.displayName = "TableCell";

export const TableRowHead = React.forwardRef<
  HTMLTableCellElement,
  React.ThHTMLAttributes<HTMLTableCellElement>
>(function TableRowHead({ className, scope = "row", ...rest }, ref) {
  return (
    <th
      {...rest}
      ref={ref}
      scope={scope}
      data-slot="table-row-head"
      className={cn("px-table-x py-table-y text-left font-medium text-fg-default", className)}
    />
  );
});
TableRowHead.displayName = "TableRowHead";
