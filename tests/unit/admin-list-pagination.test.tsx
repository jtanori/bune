import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/app/[locale]/admin/_list-boundary", () => ({
  withListBoundary: (page: unknown) => page,
}));

// With `isolate: false` the module cache outlives a file. A service an earlier
// file imported for real (e.g. `newsletter-service` via `unsubscribe-service`)
// would otherwise stay bound to the real DB client and bypass the spy below.
vi.hoisted(() => vi.resetModules());
const mocks = vi.hoisted(() => ({ execute: vi.fn(), user: vi.fn(), refresh: vi.fn() }));
vi.mock("@/infrastructure/db/client", async () => {
  const { drizzle } = await import("drizzle-orm/pg-proxy");
  const schema = await import("@/infrastructure/db/schema");
  return { db: drizzle(mocks.execute, { schema }) };
});
vi.mock("@/modules/auth/service", () => ({ getCurrentUser: mocks.user }));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string, args?: Record<string, unknown>) =>
    args ? `${key} ${Object.values(args).join(" ")}` : key,
}));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/app/actions/portal", () => ({
  assignOrderAction: vi.fn(),
  updateOrderStatusAction: vi.fn(),
  updateUserRoleAction: vi.fn(),
  revokeUserSessionsAction: vi.fn(),
  revokeAllSessionsAction: vi.fn(),
  drainJobsAction: vi.fn(),
  retryJobAction: vi.fn(),
  assignBookingAction: vi.fn(),
  updateBookingSessionStatusAction: vi.fn(),
  updateCollaboratorBookingSessionStatusAction: vi.fn(),
}));
vi.mock("@/app/actions/commerce", () => ({ adjustInventoryAction: vi.fn() }));
vi.mock("@/app/actions/contact", () => ({
  updateContactStatusAction: vi.fn(),
  retryContactNotificationAction: vi.fn(),
  deleteContactMessageAction: vi.fn(),
}));

import Products from "@/app/[locale]/admin/products/page";
import Orders from "@/app/[locale]/admin/orders/page";
import Customers from "@/app/[locale]/admin/customers/page";
import Users from "@/app/[locale]/admin/users/page";
import Inventory from "@/app/[locale]/admin/inventory/page";
import Jobs from "@/app/[locale]/admin/jobs/page";
import Newsletter from "@/app/[locale]/admin/newsletter/page";
import Deliverables from "@/app/[locale]/admin/deliverables/page";
import Sessions from "@/app/[locale]/admin/sessions/page";
import AdminLoading from "@/app/[locale]/admin/_list-loading";
import AdminError from "@/app/[locale]/admin/error";
import {
  MAX_PAGE,
  PAGE_SIZE,
  pageHref,
  pageNumber,
  paginationFooter,
} from "@/app/[locale]/admin/_pagination";

const params = Promise.resolve({ locale: "en" });
const routes = [
  Products,
  Orders,
  Customers,
  Users,
  Inventory,
  Jobs,
  Newsletter,
  Deliverables,
  Sessions,
];
beforeEach(() => {
  mocks.refresh.mockClear();
  mocks.user.mockResolvedValue({ id: "admin", role: "admin" });
  mocks.execute.mockReset().mockResolvedValue({ rows: [] });
});

// Resolve post-authorization async list components in this non-RSC renderer.
async function resolveRoute(route: typeof Users, props: Parameters<typeof Users>[0]) {
  const result = await route(props);
  return await result.type(result.props);
}

function callsFor(table: string) {
  return mocks.execute.mock.calls.filter(([sql]) => (sql as string).includes(`from "${table}"`));
}

describe("admin list routes execute SQL windows (real Drizzle query builder)", () => {
  it.each([
    ["products", Products],
    ["orders", Orders],
    ["users", Users],
    ["customers", Customers],
    ["inventory", Inventory],
    ["jobs", Jobs],
    ["newsletter", Newsletter],
    ["deliverables", Deliverables],
    ["sessions", Sessions],
  ] as const)(
    "%s requests 25 rows + lookahead, with offset and deterministic order",
    async (_name, route) => {
      const html = renderToStaticMarkup(
        await resolveRoute(route, { params, searchParams: Promise.resolve({ page: "3" }) }),
      );
      const windows = mocks.execute.mock.calls.filter(
        ([sql, args]) => (sql as string).includes("limit") && (args as unknown[]).includes(26),
      );
      expect(windows.length).toBeGreaterThan(0);
      expect(
        windows.some(
          ([sql, args]) => (sql as string).includes("offset") && (args as unknown[]).includes(50),
        ),
      ).toBe(true);
      for (const [sql] of windows) expect(sql).toMatch(/order by.*"id"/);
      expect(html).toContain('data-state="empty"');
      expect(html).toContain('rel="prev"');
      expect(html).not.toContain('rel="next"');
    },
  );

  it("products filters run inside SQL, not after pagination", async () => {
    await resolveRoute(Products, {
      params,
      searchParams: Promise.resolve({ page: "2", q: "needle", type: "digital", archived: "0" }),
    });
    const [sql, args] = callsFor("products")[0]!;
    expect(sql).toMatch(/where.*product_type.*is_archived.*ilike.*order by.*limit.*offset/);
    expect(args).toEqual(expect.arrayContaining(["digital", false, "%needle%", 26, 25]));
  });

  it("orders applies status and customer/guest/order search in SQL", async () => {
    await resolveRoute(Orders, {
      params,
      searchParams: Promise.resolve({ page: "2", q: "buyer", status: "paid" }),
    });
    const [sql, args] = callsFor("orders")[0]!;
    expect(sql).toMatch(
      /left join.*where.*status.*order_number.*coalesce.*guest_email.*order by.*limit.*offset/,
    );
    expect(args).toEqual(expect.arrayContaining(["paid", "%buyer%", 26, 25]));
  });

  it("customers keeps customer-only search in the paged SQL query", async () => {
    await resolveRoute(Customers, {
      params,
      searchParams: Promise.resolve({ page: "2", q: "buyer" }),
    });
    const [sql, args] = callsFor("users")[0]!;
    expect(sql).toMatch(/where.*role.*email.*order by.*limit.*offset/);
    expect(args).toEqual(expect.arrayContaining(["customer", "%buyer%", 26, 25]));
  });

  it("sessions preserves all SQL predicates", async () => {
    await resolveRoute(Sessions, {
      params,
      searchParams: Promise.resolve({
        page: "2",
        when: "all",
        status: "confirmed",
        collaborator: "c1",
        from: "2026-01-01",
        to: "2026-12-31",
      }),
    });
    const [sql, args] = callsFor("bookings")[0]!;
    expect(sql).toMatch(
      /where.*collaborator_id.*status.*scheduled_start_at.*order by.*limit.*offset/,
    );
    expect(args).toEqual(expect.arrayContaining(["c1", "confirmed", 26, 25]));
  });

  it.each([Jobs, Deliverables])("keeps two lists' offsets independent", async (route) => {
    await resolveRoute(route, {
      params,
      searchParams: Promise.resolve({ page: "2", failedPage: "4" }),
    });
    const windows = mocks.execute.mock.calls.filter(([, args]) => (args as unknown[]).includes(26));
    const failed = windows.find(
      ([sql, args]) =>
        (sql as string).includes('from "jobs"') && (args as unknown[]).includes("failed"),
    );
    const browse = windows.find(([sql, args]) =>
      route === Jobs
        ? (sql as string).includes('from "jobs"') && !(args as unknown[]).includes("failed")
        : (sql as string).includes('from "deliverables"'),
    );
    expect(failed, "failed predicate must use failedPage").toBeDefined();
    expect(failed![1]).toEqual(expect.arrayContaining([26, 75]));
    expect(failed![1]).not.toContain(25);
    expect(browse, "browse query must use page").toBeDefined();
    expect(browse![1]).toEqual(expect.arrayContaining([26, 25]));
    expect(browse![1]).not.toContain(75);
  });

  it.each(routes)("rejects collaborators before any browse query", async (route) => {
    mocks.user.mockResolvedValue({ role: "collaborator" });
    await expect(route({ params, searchParams: Promise.resolve({}) })).rejects.toThrow("REDIRECT:");
    expect(mocks.execute).not.toHaveBeenCalled();
  });

  it.each(routes)(
    "propagates failed queries rather than claiming an empty result",
    async (route) => {
      mocks.execute.mockRejectedValue(new Error("private database error"));
      await expect(
        resolveRoute(route, { params, searchParams: Promise.resolve({}) }),
      ).rejects.toThrow();
    },
  );
});

describe("route-owned pager and failure/loading boundary", () => {
  it("re-keys Suspense for changed page/filter queries", async () => {
    const { withListBoundary } = await vi.importActual<
      typeof import("@/app/[locale]/admin/_list-boundary")
    >("@/app/[locale]/admin/_list-boundary");
    const Page = async (_props: { searchParams: Promise<{ page: string }> }) => null;
    const Route = withListBoundary(Page);
    const first = await Route({ searchParams: Promise.resolve({ page: "1" }) });
    const second = await Route({ searchParams: Promise.resolve({ page: "2" }) });
    expect(first.key).not.toBe(second.key);
    expect(first.props.children.type).toBe(Page);
    expect(first.props.fallback.type).toBe(AdminLoading);
  });
  it.each([undefined, "", "0", "-1", "1.2", "wat", "1e2", "9007199254740992", ["2", "3"]])(
    "normalizes invalid page %j",
    (value) => {
      expect(pageNumber(value)).toBe(1);
    },
  );
  it("preserves filters and the other pager, but drops transient mutation feedback", () => {
    const href = pageHref(
      "/es-MX/admin/jobs",
      { q: "a & b", status: "failed", failedPage: "3", page: "1", error: "private", updated: "1" },
      2,
    );
    const url = new URL(href, "https://example.test");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: "a & b",
      status: "failed",
      failedPage: "3",
      page: "2",
    });
    // Deep pages clamp to the measured bound (ADR-039) instead of accepting
    // an unbounded offset; valid pages inside the bound are preserved.
    expect(pageNumber("40000")).toBe(MAX_PAGE);
    expect(pageNumber("40001")).toBe(MAX_PAGE);
    expect(pageNumber("1000001")).toBe(MAX_PAGE);
    expect(pageNumber("2")).toBe(2);
    expect(PAGE_SIZE).toBe(25);
    expect(MAX_PAGE).toBe(40_000);
  });
  it("renders real next/previous links with route query values", async () => {
    const html = renderToStaticMarkup(
      await paginationFooter("en", "/en/admin/products", { q: "needle", type: "digital" }, 2, true),
    );
    expect(html).toContain('rel="next"');
    expect(html).toContain('rel="prev"');
    expect(html).toContain("q=needle&amp;type=digital&amp;page=3");
  });
  it("shows the visible depth cap instead of a next link at MAX_PAGE", async () => {
    const html = renderToStaticMarkup(
      await paginationFooter("en", "/en/admin/orders", {}, MAX_PAGE, true),
    );
    expect(html).toContain('data-testid="pagination-cap-page"');
    expect(html).toContain('role="status"');
    expect(html).toContain("40,000");
    expect(html).toContain('rel="prev"');
    expect(html).not.toContain('rel="next"');
    // Genuinely the last page at the cap: no cap notice, still no next link.
    const last = renderToStaticMarkup(
      await paginationFooter("en", "/en/admin/orders", {}, MAX_PAGE, false),
    );
    expect(last).not.toContain("pagination-cap");
    expect(last).not.toContain('rel="next"');
  });
  it("announces pending route data using the existing loading contract", async () => {
    const html = renderToStaticMarkup(await AdminLoading());
    expect(html).toContain('data-state="loading"');
    expect(html).toContain('aria-busy="true"');
    expect(html).toContain("listLoading");
  });
  it("errors expose recovery without reflecting the database error", () => {
    const reset = vi.fn();
    const element = AdminError({ error: new Error("SECRET_SQL"), reset });
    const html = renderToStaticMarkup(element);
    expect(html).toContain('data-state="error"');
    expect(html).toContain('role="alert"');
    expect(html).toContain("listRetry");
    expect(html).not.toContain("SECRET_SQL");
    element.props.action.props.onClick();
    expect(reset).toHaveBeenCalledOnce();
    expect(mocks.refresh).toHaveBeenCalledOnce();
    expect(mocks.refresh.mock.invocationCallOrder[0]).toBeLessThan(
      reset.mock.invocationCallOrder[0]!,
    );
  });
});
