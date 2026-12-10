import React from "react";
import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  isNavItemActive,
  normalizeNavPath,
  selectCurrentNavHref,
} from "@/components/surfaces/admin/admin-nav-active";
import {
  FlatNavigation,
  GroupedNavigation,
} from "@/components/surfaces/admin/admin-nav";
import type {
  AdminNavigationGroup,
  AdminNavigationItem,
} from "@/components/surfaces/admin/admin-surface-contract";

function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element);
}

const groups: AdminNavigationGroup[] = [
  {
    id: "overview",
    label: "Overview",
    items: [{ href: "/en/admin", label: "Dashboard" }],
  },
  {
    id: "catalog",
    label: "Catalog",
    items: [
      { href: "/en/admin/products", label: "Products", testId: "nav-products" },
      { href: "/en/admin/products/new", label: "+ New Product", testId: "nav-new-product" },
    ],
  },
  {
    id: "sales",
    label: "Sales & Bookings",
    items: [
      { href: "/en/admin/orders", label: "Recent Orders" },
      { href: "/en/admin/sessions", label: "Sessions", testId: "nav-sessions" },
    ],
  },
  {
    id: "operations",
    label: "Operations",
    collapsible: true,
    items: [{ href: "/en/admin/jobs", label: "Jobs Queue" }],
  },
];

const owner: AdminNavigationItem[] = [
  { href: "/en/admin/settings/legal", label: "Legal settings", testId: "nav-legal" },
];

function renderGroups(currentPath: string): string {
  return render(
    <GroupedNavigation
      groups={groups}
      label="Store Administration"
      orientation="vertical"
      testId="admin-nav-primary"
      surface="sidebar"
      pathname={currentPath}
    />,
  );
}

function sidebarLink(html: string, testId: string): string {
  const match = new RegExp(
    `<a[^>]*data-testid="${testId}"[^>]*>`,
  ).exec(html);
  expect(match, `${testId} link missing`).not.toBeNull();
  return match![0];
}

describe("admin nav active matching (ISS-215)", () => {
  it("normalizes queries and trailing slashes", () => {
    expect(normalizeNavPath("/en/admin/products/?page=2")).toBe("/en/admin/products");
    expect(normalizeNavPath("/en/admin/")).toBe("/en/admin");
    expect(normalizeNavPath("/")).toBe("/");
  });

  it("matches exact paths and children, but not the dashboard prefix", () => {
    expect(isNavItemActive("/en/admin", "/en/admin")).toBe(true);
    expect(isNavItemActive("/en/admin/products", "/en/admin")).toBe(false);
    expect(isNavItemActive("/en/admin/products/new", "/en/admin/products")).toBe(true);
    expect(isNavItemActive("/en/admin/productsX", "/en/admin/products")).toBe(false);
  });

  it("selects only the longest matching href", () => {
    expect(
      selectCurrentNavHref("/en/admin/products/new", [
        "/en/admin/products",
        "/en/admin/products/new",
      ]),
    ).toBe("/en/admin/products/new");
    expect(
      selectCurrentNavHref("/en/admin/orders/ORD-1", ["/en/admin/orders", "/en/admin"]),
    ).toBe("/en/admin/orders");
    expect(selectCurrentNavHref("/en/admin", ["/en/admin", "/en/admin/products"])).toBe(
      "/en/admin",
    );
  });
});

describe("grouped admin navigation (ISS-215)", () => {
  it("renders the groups in order and keeps the catalog before sales", () => {
    const html = renderGroups("/en/admin");
    const catalog = html.indexOf('data-testid="nav-group-catalog"');
    const sales = html.indexOf('data-testid="nav-group-sales"');
    const overview = html.indexOf('data-testid="nav-group-overview"');
    expect(overview).toBeGreaterThanOrEqual(0);
    expect(catalog).toBeGreaterThan(overview);
    expect(sales).toBeGreaterThan(catalog);
    expect(html).toContain("Overview");
    expect(html).toContain("Catalog");
    expect(html).toContain("Sales &amp; Bookings");
  });

  it("marks only the longest matching item current", () => {
    const html = renderGroups("/en/admin/products/new");
    expect(sidebarLink(html, "nav-new-product")).toContain('aria-current="page"');
    expect(sidebarLink(html, "nav-products")).not.toContain("aria-current");
  });

  it("opens the collapsible group only when a child is active", () => {
    const closed = renderGroups("/en/admin");
    const open = renderGroups("/en/admin/jobs");
    const details = (html: string) =>
      /<details[^>]*data-testid="nav-group-operations"[^>]*>/.exec(html)?.[0] ?? "";
    expect(details(closed)).not.toContain("open");
    expect(details(open)).toContain("open");
  });
});

describe("flat secondary navigation (ISS-215)", () => {
  it("marks the owner legal link current", () => {
    const html = render(
      <FlatNavigation
        items={owner}
        label="Store Administration"
        orientation="vertical"
        testId="admin-nav-secondary"
        surface="sidebar"
        pathname="/en/admin/settings/legal"
      />,
    );
    expect(sidebarLink(html, "nav-legal")).toContain('aria-current="page"');
  });
});
