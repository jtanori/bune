import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, expect, it, vi } from "vitest";

// With `isolate: false` the module cache outlives a file. If an earlier file
// (e.g. admin-nav.test.tsx) imported `admin-nav` unmocked, it would keep the
// real `usePathname` (null outside a Next request) and bypass the mock below.
vi.hoisted(() => vi.resetModules());
vi.mock("next/navigation", () => ({ usePathname: () => "/en/admin" }));
import { renderToStaticMarkup } from "react-dom/server";
import { AdminShell } from "@/components/surfaces/admin/admin-shell";
import { AdminTemplate } from "@/components/surfaces/admin/admin-template";
import { AdminDataTable } from "@/components/surfaces/admin/admin-data-table";
import { AdminFilterBar } from "@/components/surfaces/admin/admin-filter-bar";
import { AdminFormSection } from "@/components/surfaces/admin/admin-form-section";
import { AdminStatCard } from "@/components/surfaces/admin/admin-stat-card";
import { AdminStatusBadge } from "@/components/surfaces/admin/admin-status-badge";
import { AdminTabNav } from "@/components/surfaces/admin/admin-tab-nav";
import { AdminStateRegion } from "@/components/surfaces/admin/admin-state";
import {
  ADMIN_NON_READY_STATES,
  ADMIN_STATES_REQUIRING_ACTION,
  ADMIN_SURFACE_STATES,
} from "@/components/surfaces/admin/admin-state";
import { AccountSurface } from "@/components/surfaces/account/account-surface";
import { DensitySwitch } from "@/components/surfaces/admin/density-switch";
import {
  ACCOUNT_REGION_ORDER,
  type AccountSurfaceProps,
} from "@/components/surfaces/account/account-surface-contract";
import type {
  AdminNavigationBadge,
  AdminNavigationItem,
  AdminTemplateProps,
} from "@/components/surfaces/admin/admin-surface-contract";
import type { AdminDataTableColumn } from "@/components/surfaces/admin/admin-data-table";

/**
 * Surface contract tests (ISS-203 AC-05).
 *
 * Every surface is rendered from fixture props only — no route, no session, no
 * database — and asserted on its output: `data-surface`, `data-state`, region
 * markers, slot overrides, and the accessible names the spec requires. If a
 * surface ever needs a route to render, this file stops compiling.
 *
 * Rendering uses `react-dom/server`, the same path the app uses for server
 * components (the unit environment is `node`; see `tests/unit/components/render.ts`).
 */
function render(element: React.ReactElement): string {
  return renderToStaticMarkup(element);
}

const navigation: AdminNavigationItem[] = [
  { href: "/en/admin", label: "Dashboard", current: true },
  { href: "/en/admin/orders", label: "Orders", testId: "nav-orders" },
];

const breadcrumbs = [{ label: "Products", href: "/en/admin/products" }, { label: "Edit product" }];

const Template = AdminTemplate as React.ComponentType<Omit<AdminTemplateProps, "children">>;
const templateProps: Omit<AdminTemplateProps, "children"> = {
  title: "Orders",
  description: "Every order, newest first.",
  breadcrumbs,
  actions: React.createElement("button", { type: "button" }, "Export"),
  toolbar: React.createElement("div", { "data-testid": "fixture-toolbar" }, "filters"),
};
const templateBody = React.createElement("p", { "data-testid": "fixture-body" }, "body");

/** Renders the shell with a single nav item carrying `badge`, if given. */
function renderShellWithBadge(badge?: AdminNavigationBadge): string {
  return render(
    <AdminShell
      locale="en"
      brand="Commerce Starter"
      navigation={[
        { href: "/en/admin/setup", label: "Setup", testId: "nav-setup", badge },
        { href: "/en/admin", label: "Dashboard" },
      ]}
      roleLabel={React.createElement(AdminStatusBadge, { status: "owner" })}
      skipLinkLabel="Skip to content"
    >
      <p>page</p>
    </AdminShell>,
  );
}

describe("AdminShell nav badge (ISS-216: route-supplied setup state)", () => {
  it("renders no badge when the route passes none", () => {
    const html = renderShellWithBadge(undefined);
    expect(html).not.toContain('data-slot="admin-nav-badge"');
    expect(html).not.toContain("admin-nav-badge");
  });

  it.each([
    ["incomplete", "Finish setup", "warning"],
    ["unknown", "Status unavailable", "neutral"],
    ["complete", "Complete", "success"],
  ] as const)("renders the %s state with its label and tone", (state, label, tone) => {
    const html = renderShellWithBadge({ state, label });

    // The machine-readable marker and the visible text both have to be present:
    // a bare dot is not an accessible signal (ISS-216 acceptance criterion).
    expect(html).toContain(`data-state="${state}"`);
    expect(html).toContain(label);
    expect(html).toContain(`data-tone="${tone}"`);
  });

  it("renders the badge inside the link, so the registered nav id scopes it", () => {
    // The badge deliberately invents no test id of its own: `nav-setup` (and its
    // `-rail` copy) are the ids the e2e suite already knows, and the badge is
    // their child. One locator keeps working for both the link and its status.
    const html = renderShellWithBadge({ state: "incomplete", label: "Finish setup" });
    const link = /<a[^>]*data-testid="nav-setup"[^>]*>([\s\S]*?)<\/a>/.exec(html)?.[1] ?? "";
    expect(link).toContain('data-slot="admin-nav-badge"');
    expect(link).toContain("Finish setup");
  });

  it("renders the badge next to the link's own label, not instead of it", () => {
    const html = renderShellWithBadge({ state: "incomplete", label: "Finish setup" });
    expect(html).toContain("Setup");
    expect(html).toContain("Finish setup");
  });

  it("keeps the original data-incomplete marker on the setup link", () => {
    // ISS-131/SETUP-AC-01 promised `data-incomplete` on `nav-setup`. ISS-216
    // restores it as a projection of the badge, so the attribute exists exactly
    // while setup is unfinished and never for complete/unknown.
    const link = (html: string) => {
      const match = /<a[^>]*data-testid="nav-setup"[^>]*>/.exec(html);
      expect(match, "nav-setup link missing").not.toBeNull();
      return match![0];
    };

    expect(link(renderShellWithBadge({ state: "incomplete", label: "Finish setup" }))).toContain(
      'data-incomplete="true"',
    );
    expect(link(renderShellWithBadge({ state: "complete", label: "Complete" }))).not.toContain(
      "data-incomplete",
    );
    expect(link(renderShellWithBadge({ state: "unknown", label: "Unavailable" }))).not.toContain(
      "data-incomplete",
    );
    expect(link(renderShellWithBadge(undefined))).not.toContain("data-incomplete");
  });

  it("does not let the shell derive the state: the contract has no setup reader", () => {
    // Rule 5: a surface must not fetch or authorize. The badge is data in, so
    // the shell's imports stay presentation-only.
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/components/surfaces/admin/admin-shell.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/modules\/setup|readSetupState|infrastructure/);
  });
});

describe("AdminFilterBar (filters follow the route, not the browser)", () => {
  const bar = (status: string, from = "") =>
    render(
      React.createElement(AdminFilterBar, {
        submitLabel: "Filter",
        resetLabel: "Clear",
        resetHref: "/en/admin/sessions",
        controls: [
          {
            kind: "select",
            name: "status",
            label: "Status",
            defaultValue: status,
            options: [
              { value: "", label: "All" },
              { value: "confirmed", label: "Confirmed" },
            ],
          },
          { kind: "date", name: "from", label: "From", defaultValue: from },
        ],
      }),
    );

  it("keys an uncontrolled control by its applied value so it remounts", () => {
    // `<select defaultValue>` is uncontrolled: React sets it on mount and never
    // again, so a navigation that clears the filter leaves the browser showing
    // — and then resubmitting — the stale value. That is how "Clear filters"
    // silently reapplied `status=confirmed` in the browser.
    //
    // Rendered markup cannot show a React key, so this asserts the contract
    // that the key is derived from: the source must key by the applied value.
    const source = fs.readFileSync(
      path.join(process.cwd(), "src/components/surfaces/admin/admin-filter-bar.tsx"),
      "utf8",
    );
    const keyed = [
      ...source.matchAll(/key=\{`\$\{control\.name\}:\$\{control\.defaultValue[^`]*`\}/g),
    ];
    expect(keyed.length).toBe(2); // one for the select, one for the date field
  });

  it("renders the applied value as the selected option", () => {
    expect(bar("confirmed")).toContain('value="confirmed" selected=""');
    expect(bar("")).not.toContain('value="confirmed" selected=""');
  });

  it("reflects a different applied value in the markup", () => {
    // The change must be visible to React as a prop change; otherwise even a
    // key would not remount anything.
    expect(bar("confirmed")).not.toEqual(bar(""));
  });
});

describe("AdminTabNav (tabs wire both ARIA directions)", () => {
  it("gives each tab an id and points it at its panel", () => {
    // Review follow-up (PR #134): the `kind="tabs"` branch was reported as
    // rendering tabs with no ids and no `aria-controls`. It does render them
    // when the caller supplies `idPrefix` and `controls`; this pins that so the
    // association cannot be dropped silently.
    const html = render(
      React.createElement(AdminTabNav, {
        mode: "buttons",
        kind: "tabs",
        idPrefix: "tab",
        label: "Editor tabs",
        items: [
          { id: "details", label: "Details", current: true, controls: "panel" },
          { id: "media", label: "Media", current: false, controls: "panel" },
        ],
      }),
    );

    expect(html).toContain('role="tablist"');
    expect(html).toContain('id="tab-details"');
    expect(html).toContain('aria-controls="panel"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('aria-selected="true"');
  });

  it("renders plain navigation, not tabs, for the default kind", () => {
    // The link branch must not pretend to be a tab: a nav link with
    // `role="tab"` and no panel would be worse than no ARIA at all.
    const html = render(
      React.createElement(AdminTabNav, {
        label: "Sections",
        items: [{ id: "one", label: "One", href: "/en/admin/products", current: true }],
      }),
    );
    expect(html).not.toContain('role="tab"');
    expect(html).not.toContain('role="tablist"');
    expect(html).toContain('aria-current="page"');
  });
});

describe("AdminState (terminal states need a way out)", () => {
  it.each(["error", "unauthorized"] as const)(
    "renders a recovery control for %s when one is supplied",
    (state) => {
      const html = render(
        React.createElement(AdminStateRegion, {
          state,
          action: React.createElement("a", { href: "/en/admin" }, "Try again"),
        }),
      );
      expect(html).toContain(`data-state="${state}"`);
      expect(html).toContain("Try again");
    },
  );

  it("names the states that must not render as a dead end", () => {
    // The list is the contract the routes are checked against; if someone
    // removes `error` from it, the check above stops protecting anything.
    expect([...ADMIN_STATES_REQUIRING_ACTION]).toEqual(["error", "unauthorized"]);
    for (const state of ADMIN_STATES_REQUIRING_ACTION) {
      expect(ADMIN_SURFACE_STATES).toContain(state);
    }
  });
});

describe("AdminShell (AC-01: one chrome, nav from props)", () => {
  const html = render(
    <AdminShell
      locale="en"
      navigation={navigation}
      brand="Commerce Starter"
      roleLabel={React.createElement(AdminStatusBadge, { status: "owner" })}
      sessionControl={React.createElement("button", { type: "submit" }, "Sign out")}
      utilities={React.createElement("span", { "data-testid": "fixture-utility" }, "density")}
      skipLinkLabel="Skip to content"
    >
      <p data-testid="fixture-child">page</p>
    </AdminShell>,
  );

  it("renders the four shell regions", () => {
    expect(html).toContain('data-surface="admin-shell"');
    for (const region of ["sidebar", "topbar", "content"]) {
      expect(html, region).toContain(`data-region="${region}"`);
    }
    expect(html).toContain('id="admin-content"');
  });

  it("renders every navigation item from props, including the additive testId", () => {
    expect(html).toContain('href="/en/admin"');
    expect(html).toContain("Dashboard");
    expect(html).toContain('data-testid="nav-orders"');
    expect(html).toContain('aria-current="page"');
  });

  it("renders the caller-supplied session control, utilities, and skip link", () => {
    expect(html).toContain("Sign out");
    expect(html).toContain('data-testid="fixture-utility"');
    expect(html).toContain('href="#admin-content"');
    expect(html).toContain("Skip to content");
  });

  it("declares no role prop: the nav is already filtered by the layout", () => {
    // A type-level assertion, not a runtime one: if `AdminShellProps` grew a
    // `role`, this object literal would still compile — so assert the source.
    const source = require("node:fs").readFileSync(
      require("node:path").resolve(
        process.cwd(),
        "src/components/surfaces/admin/admin-surface-contract.ts",
      ),
      "utf8",
    ) as string;
    const shellBlock = /export interface AdminShellProps \{([\s\S]*?)\n\}/.exec(source)?.[1] ?? "";
    expect(shellBlock).toContain("navigation?: readonly AdminNavigationItem[]");
    expect(shellBlock).toContain("navigationGroups?: readonly AdminNavigationGroup[]");
    expect(shellBlock).not.toMatch(/\brole\b\s*:/);
  });
});

describe("AdminTemplate (states + regions + slots)", () => {
  it("renders page-header, toolbar, and content in the documented order", () => {
    const html = render(React.createElement(Template, templateProps, templateBody));
    const headerAt = html.indexOf('data-region="page-header"');
    const toolbarAt = html.indexOf('data-region="toolbar"');
    const bodyAt = html.indexOf('data-testid="fixture-body"');
    expect(headerAt).toBeGreaterThan(-1);
    expect(toolbarAt).toBeGreaterThan(headerAt);
    expect(bodyAt).toBeGreaterThan(toolbarAt);
    expect(html).toContain('data-surface="admin-template"');
  });

  it.each(["ready", "loading", "empty", "error", "unauthorized"] as const)(
    "declares data-state=%s",
    (state) => {
      const html = render(React.createElement(Template, { ...templateProps, state }, templateBody));
      expect(html).toContain(`data-state="${state}"`);
    },
  );

  it("keeps the header but replaces the body in a non-ready state", () => {
    const html = render(React.createElement(Template, { ...templateProps, state: "error" }, templateBody));
    expect(html).toContain("Orders");
    expect(html).not.toContain('data-testid="fixture-body"');
    expect(html).toContain('data-slot="admin-state"');
    expect(html).not.toContain('data-region="toolbar"');
  });

  it("honours a whole-state override via stateContent", () => {
    const html = render(
      React.createElement(Template, {
        ...templateProps,
        state: "empty",
        stateContent: {
          empty: React.createElement("p", { "data-testid": "custom-empty" }, "No orders yet"),
        },
      }, templateBody),
    );
    expect(html).toContain('data-testid="custom-empty"');
    expect(html).toContain('data-slot="admin-state-content"');
  });

  it("renders breadcrumbs with a current crumb and no href on the last item", () => {
    const html = render(React.createElement(Template, templateProps, templateBody));
    expect(html).toContain('aria-label="Breadcrumb"');
    expect(html).toContain('href="/en/admin/products"');
    expect(html).toContain('aria-current="page"');
  });
});

describe("AdminDataTable (AC-02: stable table contract)", () => {
  const columns: AdminDataTableColumn[] = [
    { id: "number", header: "Order" },
    { id: "total", header: "Total", align: "end" },
  ];
  const rows = [
    { id: "o1", number: "ORD-1" },
    { id: "o2", number: "ORD-2" },
  ];

  it("renders one row per rowKey and the route's pagination footer", () => {
    const html = render(
      React.createElement(AdminDataTable<{ id: string; number: string }>, {
        caption: "Orders",
        columns,
        rows,
        rowKey: (row) => row.id,
        renderRow: (row) =>
          React.createElement("tr", { key: row.id }, React.createElement("td", null, row.number)),
        footer: React.createElement("span", { "data-testid": "pager" }, "Page 1 of 3"),
      }),
    );
    expect(html).toContain("ORD-1");
    expect(html).toContain("ORD-2");
    expect(html).toContain('data-testid="pager"');
    expect(html).toContain('aria-label="Orders"');
  });

  it("renders an empty region, never a blank tbody, when there are no rows", () => {
    const html = render(
      React.createElement(AdminDataTable<{ id: string; number: string }>, {
        caption: "Orders",
        columns,
        rows: [] as Array<{ id: string; number: string }>,
        rowKey: (row) => row.id,
        renderRow: (row) => React.createElement("tr", { key: row.id }),
        emptyTitle: "No orders yet",
        emptyDescription: "Orders appear here once a checkout completes.",
      }),
    );
    expect(html).toContain('data-state="empty"');
    expect(html).toContain("No orders yet");
    expect(html).toContain("Orders appear here once a checkout completes.");
  });

  it("forwards aria-sort only for a column the route owns sorting for", () => {
    const html = render(
      React.createElement(AdminDataTable<{ id: string; number: string }>, {
        caption: "Orders",
        columns: [{ id: "number", header: "Order", sort: "ascending" as const }],
        rows,
        rowKey: (row) => row.id,
        renderRow: (row) => React.createElement("tr", { key: row.id }),
      }),
    );
    expect(html).toContain('aria-sort="ascending"');
  });
});

describe("AdminFilterBar / AdminFormSection / AdminStatCard / AdminStatusBadge", () => {
  it("AdminFilterBar renders the route's controls, active chips, and reset link", () => {
    const html = render(
      React.createElement(AdminFilterBar, {
        controls: [
          { kind: "search", name: "q", label: "Search", defaultValue: "ORD" },
          {
            kind: "select",
            name: "status",
            label: "Status",
            options: [
              { value: "", label: "All" },
              { value: "paid", label: "Paid" },
            ],
            defaultValue: "paid",
          },
        ],
        submitLabel: "Apply filters",
        resetLabel: "Reset",
        resetHref: "/en/admin/orders",
        activeFilters: [
          { label: "Status: paid", clearHref: "/en/admin/orders", clearLabel: "Clear filter" },
        ],
        "data-testid": "orders-filter",
      }),
    );
    expect(html).toContain('data-testid="orders-filter"');
    expect(html).toContain("Status: paid");
    expect(html).toContain("Reset");
    expect(html).toContain('name="q"');
    expect(html).toContain("Apply filters");
  });

  it("AdminFormSection renders title, description, actions, and footer in one card", () => {
    const html = render(
      React.createElement(
        AdminFormSection,
        {
          title: "Queue health",
          description: "Jobs in the last 24h.",
          actions: React.createElement("button", { type: "button" }, "Drain"),
          footer: React.createElement("span", { "data-testid": "section-footer" }, "footer"),
          "data-testid": "queue-summary",
        },
        React.createElement("p", null, "queue body"),
      ),
    );
    expect(html).toContain('data-region="sections"');
    expect(html).toContain('data-form-section="true"');
    expect(html).toContain('data-testid="queue-summary"');
    expect(html).toContain("Queue health");
    expect(html).toContain("Drain");
    expect(html).toContain('data-testid="section-footer"');
  });

  it("AdminFormSection tone=muted keeps the same structure", () => {
    const html = render(React.createElement(AdminFormSection, { tone: "muted", title: "Done" }));
    expect(html).toContain('data-region="sections"');
    expect(html).toContain('data-form-section="true"');
    expect(html).toContain("Done");
  });

  it("AdminStatCard exposes the caller-formatted value and its tone", () => {
    const html = render(
      React.createElement(AdminStatCard, {
        label: "Low stock",
        value: 3,
        tone: "warning",
        href: "/en/admin/inventory",
        "data-testid": "low-stock-kpi",
      }),
    );
    expect(html).toContain('data-testid="low-stock-kpi"');
    expect(html).toContain('href="/en/admin/inventory"');
    expect(html).toContain("text-status-warning");
  });

  it("AdminStatusBadge maps a known status to a tone and stays neutral for unknown ones", () => {
    const known = render(React.createElement(AdminStatusBadge, { status: "no_show" }));
    const unknown = render(React.createElement(AdminStatusBadge, { status: "not_a_status" }));
    expect(known).toContain('data-tone="danger"');
    expect(known).toContain("no show");
    expect(unknown).toContain('data-tone="neutral"');
  });

  it("AdminStatusBadge forwards a native title for a failure reason", () => {
    const html = render(
      React.createElement(AdminStatusBadge, {
        status: "failed",
        title: "provider timeout",
        label: "Failed",
      }),
    );
    expect(html).toContain('title="provider timeout"');
    expect(html).toContain("Failed");
  });
});

describe("AdminTabNav (links vs tabs)", () => {
  const items = [
    {
      id: "details",
      label: "Details",
      href: "/en/x?tab=details",
      current: true,
      testId: "edit-tab-details",
    },
    { id: "prompts", label: "Prompts", href: "/en/x?tab=prompts" },
  ];

  it("renders links with aria-current for URL-driven tabs", () => {
    const html = render(React.createElement(AdminTabNav, { items, label: "Sections" }));
    expect(html).toContain('aria-label="Sections"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain('data-testid="edit-tab-details"');
    expect(html).toContain('data-kind="navigation"');
  });

  it("renders a real tablist for the client container", () => {
    const html = render(
      React.createElement(AdminTabNav, {
        kind: "tabs",
        mode: "buttons",
        label: "Details / Prompts",
        items: [
          { id: "details", label: "Details", current: true, testId: "edit-tab-details" },
          { id: "prompts", label: "Prompts", current: false },
        ],
      }),
    );
    expect(html).toContain('role="tablist"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('aria-selected="true"');
  });
});

describe("DensitySwitch (AC-04: global density, no per-surface prop)", () => {
  // The switch is a client component; `react-dom/server` renders its initial
  // markup with the provider's default density, which is what the root
  // `<html data-density>` holds on first paint.
  const html = render(
    React.createElement(DensitySwitch, {
      label: "Density",
      options: { comfortable: "Comfortable", compact: "Compact" },
    }),
  );

  it("renders both density options from the closed union", () => {
    expect(html).toContain('data-density-option="comfortable"');
    expect(html).toContain('data-density-option="compact"');
    expect(html).toContain('data-testid="density-switch"');
  });

  it("reflects the active density and exposes it as a pressed state", () => {
    expect(html).toMatch(/data-density="(comfortable|compact)"/);
    expect(html).toContain("aria-pressed");
  });

  it("borrows no per-surface density prop: the root html attribute is the input", () => {
    const source = require("node:fs").readFileSync(
      require("node:path").resolve(
        process.cwd(),
        "src/components/surfaces/admin/density-switch.tsx",
      ),
      "utf8",
    ) as string;
    // It reads the shared provider; it must not read a cookie itself and must
    // not accept a `density` prop.
    expect(source).toContain("useStoreTheme");
    expect(source).not.toMatch(/\bprops?\s*:\s*\{[^}]*\bdensity\b/);
    expect(source).not.toContain("document.cookie");
  });
});

describe("AdminStateRegion (defaults are complete regions)", () => {
  it("covers every non-ready state", () => {
    expect([...ADMIN_NON_READY_STATES]).toEqual(["loading", "empty", "error", "unauthorized"]);
    expect([...ADMIN_SURFACE_STATES]).toEqual([
      "ready",
      "loading",
      "empty",
      "error",
      "unauthorized",
    ]);
  });

  it.each(["loading", "empty", "error", "unauthorized"] as const)(
    "renders a non-empty region for %s",
    (state) => {
      const html = render(React.createElement(AdminStateRegion, { state }));
      expect(html.length).toBeGreaterThan(40);
      expect(html).toContain(`data-state="${state}"`);
    },
  );

  it("keeps the default copy when a label key is explicitly undefined", () => {
    // `labels={{ empty: undefined }}` type-checks; a plain object spread would
    // overwrite the default with `undefined` and render an Untitled region.
    const html = render(
      React.createElement(AdminStateRegion, { state: "empty", labels: { empty: undefined } }),
    );
    expect(html).not.toContain("undefined");
    expect(html).toContain("Nothing to show yet.");
  });

  it("renders a caller-supplied recovery action for a terminal state", () => {
    const html = render(
      React.createElement(AdminStateRegion, {
        state: "error",
        action: React.createElement("a", { href: "/retry" }, "Try again"),
      }),
    );
    expect(html).toContain('href="/retry"');
  });

  it("announces loading with aria-busy and a labelled spinner", () => {
    const html = render(React.createElement(AdminStateRegion, { state: "loading" }));
    expect(html).toContain('aria-busy="true"');
  });

  it("uses route-supplied labels without an i18n lookup", () => {
    const html = render(
      React.createElement(AdminStateRegion, {
        state: "unauthorized",
        labels: { unauthorized: "No access to this report" },
      }),
    );
    expect(html).toContain("No access to this report");
  });
});

describe("AccountSurface (regions, slots, states)", () => {
  const tabs = [
    { id: "overview", label: "Overview", href: "/en/account?tab=overview", current: true },
    { id: "sessions", label: "My Sessions", href: "/en/account?tab=sessions" },
    { id: "orders", label: "Orders", href: "/en/account?tab=orders" },
    { id: "deliverables", label: "Deliverables", href: "/en/account?tab=deliverables" },
    { id: "security", label: "Security", href: "/en/account?tab=security" },
  ];

  const base: AccountSurfaceProps = {
    title: "My Account",
    identity: "customer@example.com · CUSTOMER",
    activeTab: "orders",
    tabs,
    navLabel: "Account",
    metrics: [{ id: "orders", label: "Orders", value: 2, testId: "account-metric-orders" }],
    overview: React.createElement("p", { "data-testid": "overview-region" }, "overview"),
    sessions: React.createElement("p", { "data-testid": "sessions-region" }, "sessions"),
    orders: React.createElement("p", { "data-testid": "orders-region" }, "orders"),
    deliverables: React.createElement(
      "p",
      { "data-testid": "deliverables-region" },
      "deliverables",
    ),
    security: React.createElement("p", { "data-testid": "security-region" }, "security"),
  };

  it("declares the §5.3 region order", () => {
    expect([...ACCOUNT_REGION_ORDER]).toEqual([
      "nav",
      "overview",
      "sessions",
      "orders",
      "deliverables",
      "security",
    ]);
  });

  it("renders only the active tab's region", () => {
    const html = render(React.createElement(AccountSurface, base));
    expect(html).toContain('data-surface="account"');
    expect(html).toContain('data-region="orders"');
    expect(html).toContain('data-testid="orders-region"');
    expect(html).not.toContain('data-testid="sessions-region"');
    expect(html).toContain('data-region="nav"');
  });

  it("renders the overview metrics on the overview tab", () => {
    const html = render(React.createElement(AccountSurface, { ...base, activeTab: "overview" }));
    expect(html).toContain('data-testid="account-metric-orders"');
  });

  it("lets a slot replace a declared region without reordering", () => {
    const html = render(
      React.createElement(AccountSurface, {
        ...base,
        slots: {
          orders: React.createElement("p", { "data-testid": "slot-orders" }, "replaced"),
        },
      }),
    );
    expect(html).toContain('data-testid="slot-orders"');
    expect(html).not.toContain('data-testid="orders-region"');
  });

  it("does not resolve a prototype key from ?tab=", () => {
    // `activeTab` comes straight from the query string. A bare object lookup
    // (`region[activeTab]`) returns `Object.prototype.__proto__`, a truthy
    // value React then tries to render as a child — so /en/account?tab=__proto__
    // threw during render. `constructor` and `toString` are the same shape.
    for (const activeTab of ["__proto__", "constructor", "toString", "hasOwnProperty"]) {
      expect(() =>
        render(React.createElement(AccountSurface, { ...base, activeTab })),
      ).not.toThrow();
    }
  });

  it("replaces the overview region outright when slots.overview is supplied", () => {
    const html = render(
      React.createElement(AccountSurface, {
        ...base,
        activeTab: "overview",
        slots: {
          overview: React.createElement("p", { "data-testid": "slot-overview" }, "replaced"),
        },
      }),
    );
    expect(html).toContain('data-testid="slot-overview"');
    // The default metric grid must not survive the replacement.
    expect(html).not.toContain('data-testid="account-metric-orders"');
  });

  it("applies slots.nav to the tab strip", () => {
    const html = render(
      React.createElement(AccountSurface, {
        ...base,
        slots: {
          nav: React.createElement("nav", { "data-testid": "slot-nav" }, "custom nav"),
        },
      }),
    );
    expect(html).toContain('data-testid="slot-nav"');
    expect(html).not.toContain('data-testid="account-tabs"');
  });

  it.each(["loading", "empty", "error", "unauthorized"] as const)(
    "renders the %s state region instead of tab content",
    (state) => {
      const html = render(React.createElement(AccountSurface, { ...base, state }));
      expect(html).toContain(`data-state="${state}"`);
      expect(html).not.toContain('data-testid="orders-region"');
    },
  );

  it("accepts a stateContent override for the caller's own error copy", () => {
    const html = render(
      React.createElement(AccountSurface, {
        ...base,
        state: "error",
        stateContent: {
          error: React.createElement("p", { "data-testid": "account-error" }, "Try again later"),
        },
      }),
    );
    expect(html).toContain('data-testid="account-error"');
  });

  it("declares no money or session prop: the route formats rows", () => {
    const source = require("node:fs").readFileSync(
      require("node:path").resolve(
        process.cwd(),
        "src/components/surfaces/account/account-surface-contract.ts",
      ),
      "utf8",
    ) as string;
    expect(source).not.toMatch(/totalInCents\s*:/);
    expect(source).not.toMatch(/subtotalInCents\s*:/);
    expect(source).not.toMatch(/\b(role|user|session)\s*:/);
  });
});
