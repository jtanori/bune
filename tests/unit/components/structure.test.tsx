import React from "react";
import { describe, expect, it } from "vitest";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { ErrorState } from "@/components/ui/error-state";
import { PageHeader } from "@/components/ui/page-header";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableRowHead,
} from "@/components/ui/table";
import { attrsOf, hasClass, render, tagAttrs } from "./render";

const rows = (
  <TableBody>
    <TableRow>
      <TableRowHead>ORD-1</TableRowHead>
      <TableCell>Paid</TableCell>
    </TableRow>
  </TableBody>
);

describe("Table primitives", () => {
  it("renders a semantic table with a caption as its accessible name", () => {
    const html = render(
      <Table caption="Recent orders">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Order</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
          </TableRow>
        </TableHead>
        {rows}
      </Table>,
    );
    expect(html).toContain("<table");
    expect(html).toContain("<caption");
    expect(html).toContain("Recent orders");
    expect(tagAttrs(html, "table")["data-labelled"]).toBe("true");
  });

  it("accepts aria-label instead of a caption and marks the table labelled", () => {
    const html = render(<Table aria-label="Orders">{rows}</Table>);
    expect(tagAttrs(html, "table")["aria-label"]).toBe("Orders");
    expect(tagAttrs(html, "table")["data-labelled"]).toBe("true");
  });

  it("reports data-labelled=false when nothing names the table", () => {
    const html = render(<Table>{rows}</Table>);
    expect(tagAttrs(html, "table")["data-labelled"]).toBe("false");
    expect(html).not.toContain("<caption");
  });

  it("defaults header cells to scope=col", () => {
    const html = render(
      <Table caption="C">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Order</TableHeaderCell>
          </TableRow>
        </TableHead>
      </Table>,
    );
    expect(html).toContain('scope="col"');
  });

  it("exposes aria-sort on sortable headers only", () => {
    const sorted = render(<TableHeaderCell sort="descending">Total</TableHeaderCell>);
    expect(tagAttrs(sorted, "th")["aria-sort"]).toBe("descending");
    expect(tagAttrs(sorted, "th")["data-sort"]).toBe("descending");
    const plain = render(<TableHeaderCell>Total</TableHeaderCell>);
    expect(plain).not.toContain("aria-sort");
  });

  it("defaults row headers to scope=row", () => {
    const html = render(
      <Table>
        <TableBody>
          <TableRow>
            <TableRowHead>ORD-1</TableRowHead>
          </TableRow>
        </TableBody>
      </Table>,
    );
    expect(html).toContain('scope="row"');
  });

  it("keeps the wrapper scrollable so wide tables cannot break layout", () => {
    expect(render(<Table caption="C">{rows}</Table>)).toContain("overflow-x-auto");
  });

  it("uses the table geometry tokens", () => {
    const html = render(
      <Table caption="C">
        <TableBody>
          <TableRow>
            <TableCell>1</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );
    // Geometry lives on the cell and row, not on the table root.
    expect(html).toContain("px-table-x");
    expect(html).toContain("py-table-y");
    expect(html).toContain("h-table-row");
  });
});

describe("EmptyState", () => {
  it("renders an explanation and the caller's action", () => {
    const html = render(
      <EmptyState
        title="No products yet"
        description="Add a product to start selling."
        action={<Button>New product</Button>}
      />,
    );
    expect(attrsOf(html)["data-slot"]).toBe("empty-state");
    expect(attrsOf(html)["data-state"]).toBe("empty");
    expect(html).toContain("No products yet");
    expect(html).toContain("New product");
    expect(html).toContain("<button");
  });

  it("works without an action, icon, or description", () => {
    const html = render(<EmptyState title="Nothing here" />);
    expect(html).toContain("Nothing here");
    expect(html).not.toContain("<button");
  });

  it("marks the icon decorative", () => {
    const html = render(<EmptyState title="T" icon={<svg data-testid="icon" />} />);
    expect(html).toContain('aria-hidden="true"');
  });

  it("does not announce itself as an error", () => {
    expect(render(<EmptyState title="T" />)).not.toContain('role="alert"');
  });
});

describe("ErrorState", () => {
  it("is an assertive alert region", () => {
    const html = render(<ErrorState title="Something went wrong" />);
    expect(attrsOf(html).role).toBe("alert");
    expect(attrsOf(html)["aria-live"]).toBe("assertive");
    expect(attrsOf(html)["data-state"]).toBe("error");
  });

  it("renders a recovery action supplied by the caller", () => {
    const html = render(
      <ErrorState title="Load failed" description="Try again." action={<Button>Retry</Button>} />,
    );
    expect(html).toContain("Retry");
    expect(html).toContain("Try again.");
  });

  it("renders text only — never an error object", () => {
    const html = render(<ErrorState title="Load failed" description={<span>Safe copy</span>} />);
    expect(html).toContain("Safe copy");
    expect(html).not.toContain("[object Object]");
    expect(html).not.toContain("Error:");
  });
});

describe("PageHeader", () => {
  it("renders an h1 title with description and actions", () => {
    const html = render(
      <PageHeader
        title="Orders"
        description="Every order in the store."
        actions={<Button>Export</Button>}
      />,
    );
    expect(html).toContain("<h1");
    expect(html).toContain("Orders");
    expect(html).toContain("Every order in the store.");
    expect(html).toContain('data-slot="page-header-actions"');
  });

  it("allows a heading level override for nested use", () => {
    expect(render(<PageHeader title="Section" as="h2" />)).toContain("<h2");
  });

  it("renders breadcrumbs before the title", () => {
    const html = render(
      <PageHeader title="Detail" breadcrumbs={<nav aria-label="Breadcrumb">Home</nav>} />,
    );
    expect(html.indexOf("Breadcrumb")).toBeLessThan(html.indexOf("Detail"));
  });

  it("uses the page-header landmark", () => {
    expect(render(<PageHeader title="Orders" />).startsWith("<header")).toBe(true);
  });
});
