import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import {
  users,
  products,
  productVariants,
  orders,
  jobs,
  newsletterSubscribers,
  bookings,
  deliverables,
  contactMessages,
  availabilityExceptions,
} from "@/infrastructure/db/schema";

// Only request-context adapters and action references are doubled. All list
// routes and services execute their production queries against real PostgreSQL.
vi.hoisted(() => vi.resetModules());
const actor = vi.hoisted(() => ({ current: { id: "", role: "admin" } }));
vi.mock("@/modules/auth/service", () => ({ getCurrentUser: async () => actor.current }));
vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string, args?: { page: number }) =>
    args ? `${key} ${args.page}` : key,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/app/[locale]/admin/_list-boundary", () => ({
  withListBoundary: (page: unknown) => page,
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
  saveCollaboratorProfileAction: vi.fn(),
  saveCollaboratorAvailabilityAction: vi.fn(),
  addAvailabilityExceptionAction: vi.fn(),
  deleteAvailabilityExceptionAction: vi.fn(),
}));
vi.mock("@/app/actions/commerce", () => ({ adjustInventoryAction: vi.fn() }));
vi.mock("@/app/actions/contact", () => ({
  updateContactStatusAction: vi.fn(),
  retryContactNotificationAction: vi.fn(),
  deleteContactMessageAction: vi.fn(),
  replyContactMessageAction: vi.fn(),
  addContactNoteAction: vi.fn(),
  assignContactMessageAction: vi.fn(),
  setContactMessageTagsAction: vi.fn(),
  bulkContactMessagesAction: vi.fn(),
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
import Contact from "@/app/[locale]/admin/contact/page";
import CustomerDetail from "@/app/[locale]/admin/customers/[id]/page";
import MyCalendar from "@/app/[locale]/admin/my-calendar/page";
import MyOrders from "@/app/[locale]/admin/my-orders/page";
import MySessions from "@/app/[locale]/admin/my-sessions/page";
import { collaboratorService } from "@/modules/collaborators/service";

const prefix = `ac02-${Date.now()}`;
const indices = Array.from({ length: 27 }, (_, n) => n);
const stamp = (n: number) => new Date(Date.UTC(2099, 0, 1, 0, n));
let customerId: string;
let collaboratorId: string;
let productIds: string[] = [];
let userIds: string[] = [];
let orderIds: string[] = [];
let jobIds: string[] = [];
let subscriberIds: string[] = [];
let bookingIds: string[] = [];
let messageIds: string[] = [];
const params = Promise.resolve({ locale: "en" });

beforeAll(async () => {
  const fixtureUsers = await db
    .insert(users)
    .values(
      indices.map((n) => ({
        email: `${prefix}-customer-${n}@example.com`,
        passwordHash: "h",
        role: "customer",
        createdAt: stamp(n),
      })),
    )
    .returning();
  const [collaborator] = await db
    .insert(users)
    .values({ email: `${prefix}-staff@example.com`, passwordHash: "h", role: "collaborator" })
    .returning();
  userIds = [...fixtureUsers.map((u) => u.id), collaborator!.id];
  customerId = fixtureUsers[0]!.id;
  collaboratorId = collaborator!.id;
  const catalog = await db
    .insert(products)
    .values(
      indices.map((n) => ({
        title: `${prefix}-product-${n}`,
        slug: `${prefix}-${n}`,
        productType: "digital",
        createdAt: stamp(n),
      })),
    )
    .returning();
  const [noise] = await db
    .insert(products)
    .values({
      title: `${prefix}-archived-noise`,
      slug: `${prefix}-noise`,
      productType: "digital",
      isArchived: true,
      createdAt: stamp(99),
    })
    .returning();
  productIds = [...catalog.map((p) => p.id), noise!.id];
  await db.insert(productVariants).values(
    catalog.map((p, n) => ({
      productId: p.id,
      name: "Default",
      sku: `!${prefix}-sku-${String(n).padStart(2, "0")}`,
      priceInCents: 100,
      currency: "USD",
    })),
  );
  const placed = await db
    .insert(orders)
    .values(
      indices.map((n) => ({
        orderNumber: `${prefix}-order-${n}`,
        userId: customerId,
        assignedToUserId: collaboratorId,
        status: "paid",
        currency: "USD",
        subtotalInCents: 123456,
        totalInCents: 123456,
        createdAt: stamp(n),
      })),
    )
    .returning();
  const [unpaid] = await db
    .insert(orders)
    .values({
      orderNumber: `${prefix}-unpaid-noise`,
      guestEmail: `${prefix}@example.com`,
      status: "pending_payment",
      currency: "USD",
      subtotalInCents: 1,
      totalInCents: 1,
      createdAt: stamp(99),
    })
    .returning();
  orderIds = [...placed.map((o) => o.id), unpaid!.id];
  const queued = await db
    .insert(jobs)
    .values(
      indices.map((n) => ({
        queue: "deliverables",
        name: `${prefix}-job-${n}`,
        status: "failed",
        payload: {},
        createdAt: stamp(n),
      })),
    )
    .returning();
  const ready = await db
    .insert(jobs)
    .values(
      indices.map((n) => ({
        queue: "other",
        name: `${prefix}-readyjob-${n}`,
        status: "completed",
        payload: {},
        createdAt: stamp(100 + n),
      })),
    )
    .returning();
  jobIds = [...queued, ...ready].map((j) => j.id);
  const subscribers = await db
    .insert(newsletterSubscribers)
    .values(
      indices.map((n) => ({ email: `${prefix}-subscriber-${n}@example.com`, createdAt: stamp(n) })),
    )
    .returning();
  subscriberIds = subscribers.map((s) => s.id);
  const sessions = await db
    .insert(bookings)
    .values(
      indices.map((n) => ({
        bookingNumber: `${prefix}-session-${n}`,
        userId: customerId,
        collaboratorId,
        scheduledStartAt: stamp(n * 30),
        scheduledEndAt: stamp(n * 30 + 30),
        durationMinutes: 30,
        status: "confirmed",
      })),
    )
    .returning();
  bookingIds = sessions.map((s) => s.id);
  await db.insert(deliverables).values(
    indices.map((n) => ({
      title: `${prefix}-file-${n}`,
      orderId: placed[n]!.id,
      userId: customerId,
      storagePath: `${prefix}/${n}`,
      fileSize: 100,
      metadata: { skipped: true, generator: "skipped" },
      createdAt: stamp(n),
    })),
  );
  await db.insert(availabilityExceptions).values(
    indices.map((n) => ({
      collaboratorId,
      startsAt: stamp(n),
      endsAt: stamp(n + 30),
      type: "blocked",
      reason: `${prefix}-exception-${n}`,
    })),
  );
  const messages = await db
    .insert(contactMessages)
    .values(
      indices.map((n) => ({
        name: "Test",
        email: `${prefix}@example.com`,
        subject: `${prefix}-contact-${n}`,
        body: "Test enquiry",
        status: "open",
        createdAt: stamp(n),
      })),
    )
    .returning();
  messageIds = messages.map((m) => m.id);
});
beforeEach(() => {
  actor.current = { id: collaboratorId, role: "admin" };
});
afterAll(async () => {
  if (messageIds.length)
    await db.delete(contactMessages).where(inArray(contactMessages.id, messageIds));
  if (bookingIds.length) await db.delete(bookings).where(inArray(bookings.id, bookingIds));
  if (jobIds.length) await db.delete(jobs).where(inArray(jobs.id, jobIds));
  if (subscriberIds.length)
    await db.delete(newsletterSubscribers).where(inArray(newsletterSubscribers.id, subscriberIds));
  if (orderIds.length) await db.delete(orders).where(inArray(orders.id, orderIds));
  if (productIds.length) await db.delete(products).where(inArray(products.id, productIds));
  if (userIds.length) await db.delete(users).where(inArray(users.id, userIds));
  // The repository shares a module cache across files; do not leave route
  // imports bound to this file's request-context doubles for action tests.
  vi.resetModules();
});

// Capability-gated routes authorize before returning async list boundaries.
async function resolveRoute(route: typeof Users, props: Parameters<typeof Users>[0]) {
  const result = await route(props);
  return await result.type(result.props);
}

function visibleLabels(html: string, kind: string) {
  return [...html.matchAll(new RegExp(`${prefix}-${kind}-(\\d+)(?!\\d)`, "g"))].map((m) =>
    Number(m[1]),
  );
}

describe("AC-02 actual route pagination on PostgreSQL", () => {
  it.each([
    ["product", Products, { q: prefix, type: "digital", archived: "0" }],
    ["order", Orders, { q: prefix, status: "paid" }],
    ["customer", Customers, { q: prefix }],
    ["customer", Users, {}],
    ["subscriber", Newsletter, {}],
    ["session", Sessions, { when: "all", status: "confirmed" }],
    ["file", Deliverables, {}],
    ["contact", Contact, { status: "open" }],
  ] as const)(
    "%s browse moves from first 25 to remaining records",
    async (kind, route, filters) => {
      const first = renderToStaticMarkup(
        await resolveRoute(route, {
          params,
          searchParams: Promise.resolve({ ...filters, page: "1", failedPage: "1" }),
        }),
      );
      const second = renderToStaticMarkup(
        await resolveRoute(route, {
          params,
          searchParams: Promise.resolve({ ...filters, page: "2", failedPage: "2" }),
        }),
      );
      const a = new Set(visibleLabels(first, kind));
      const b = new Set(visibleLabels(second, kind));
      expect(a.size).toBe(25);
      expect(b.size).toBe(2);
      expect([...a].filter((n) => b.has(n))).toEqual([]);
      expect([...a, ...b].sort((x, y) => x - y)).toEqual(indices);
      expect(first).toContain('rel="next"');
      expect(second).toContain('rel="prev"');
      expect(first).not.toContain(`${prefix}-archived-noise`);
      expect(first).not.toContain(`${prefix}-unpaid-noise`);
    },
  );

  it.each([Jobs, Deliverables])(
    "associates each independent pager with its own collection",
    async (route) => {
      const first = renderToStaticMarkup(
        await resolveRoute(route, {
          params,
          searchParams: Promise.resolve({ page: "1", failedPage: "2" }),
        }),
      );
      const second = renderToStaticMarkup(
        await resolveRoute(route, {
          params,
          searchParams: Promise.resolve({ page: "2", failedPage: "1" }),
        }),
      );
      const collection = (html: string, failed: boolean) => {
        if (route === Deliverables && failed) return html.match(/<ul\b[\s\S]*?<\/ul>/)?.[0] ?? "";
        const caption =
          route === Jobs ? (failed ? "failedJobsList" : "jobs") : "generatedDeliverables";
        return (
          [...html.matchAll(/<table\b[\s\S]*?<\/table>/g)].find(([table]) =>
            table.includes(`aria-label="${caption}"`),
          )?.[0] ?? ""
        );
      };
      const kind = route === Jobs ? "readyjob" : "file";
      expect(new Set(visibleLabels(collection(first, false), kind)).size).toBe(25);
      expect(new Set(visibleLabels(collection(second, false), kind)).size).toBe(2);
      expect(new Set(visibleLabels(collection(first, true), "job")).size).toBe(2);
      expect(new Set(visibleLabels(collection(second, true), "job")).size).toBe(25);
      expect(collection(first, true)).not.toContain(`${prefix}-readyjob-`);
      expect(first).toContain("page=2&amp;failedPage=2");
      expect(first).toContain("page=1&amp;failedPage=1");
      expect(second).toContain("page=1&amp;failedPage=1");
      expect(second).toContain("page=2&amp;failedPage=2");
    },
  );

  it("inventory windows variants with their product relation, not joined duplicate rows", async () => {
    const first = renderToStaticMarkup(
      await resolveRoute(Inventory, { params, searchParams: Promise.resolve({ page: "1" }) }),
    );
    const second = renderToStaticMarkup(
      await resolveRoute(Inventory, { params, searchParams: Promise.resolve({ page: "2" }) }),
    );
    expect(new Set(visibleLabels(first, "sku")).size).toBe(25);
    expect(new Set(visibleLabels(second, "sku")).size).toBe(2);
  });

  it("keeps filters on actual product next links and supports empty and out-of-range recovery", async () => {
    const html = renderToStaticMarkup(
      await resolveRoute(Products, {
        params,
        searchParams: Promise.resolve({ q: prefix, type: "digital", archived: "0" }),
      }),
    );
    expect(html).toContain(`q=${prefix}&amp;type=digital&amp;archived=0&amp;page=2`);
    const empty = renderToStaticMarkup(
      await resolveRoute(Products, {
        params,
        searchParams: Promise.resolve({ q: `${prefix}-absent` }),
      }),
    );
    expect(empty).toContain('data-state="empty"');
    expect(empty).not.toContain('rel="next"');
    const beyond = renderToStaticMarkup(
      await resolveRoute(Products, {
        params,
        searchParams: Promise.resolve({ q: prefix, page: "3" }),
      }),
    );
    expect(beyond).toContain('data-state="empty"');
    expect(beyond).toContain('rel="prev"');
  });

  it("customer histories page independently", async () => {
    const detail = await CustomerDetail({
      params: Promise.resolve({ locale: "en", id: customerId }),
      searchParams: Promise.resolve({ ordersPage: "2", sessionsPage: "1", filesPage: "2" }),
    });
    // Resolve the post-lookup server history component; only Suspense itself is
    // bypassed by the boundary double. Both route stages use real PostgreSQL.
    const html = renderToStaticMarkup(await detail.type(detail.props));
    expect(new Set(visibleLabels(html, "order")).size).toBe(2);
    expect(new Set(visibleLabels(html, "session")).size).toBe(25);
    expect(new Set(visibleLabels(html, "file")).size).toBe(2);
    expect(html).toContain("ordersPage=2&amp;sessionsPage=2&amp;filesPage=2");
  });

  it("collaborator windows stay assigned-only and money-free", async () => {
    actor.current = { id: collaboratorId, role: "collaborator" };
    const first = await collaboratorService.getAssignedOrdersForCollaborator(collaboratorId, {
      limit: 26,
      offset: 0,
    });
    const second = await collaboratorService.getAssignedOrdersForCollaborator(collaboratorId, {
      limit: 26,
      offset: 25,
    });
    expect(first).toHaveLength(26);
    expect(second).toHaveLength(2);
    for (const row of [...first, ...second]) {
      expect(row.assignedToUserId).toBe(collaboratorId);
      expect(row).not.toHaveProperty("totalInCents");
      expect(row).not.toHaveProperty("subtotalInCents");
    }
    const html = renderToStaticMarkup(
      await MyOrders({ params, searchParams: Promise.resolve({ page: "2" }) }),
    );
    expect(new Set(visibleLabels(html, "order")).size).toBe(2);
    expect(html).not.toContain("123456");
    const sessions = renderToStaticMarkup(
      await MySessions({ params, searchParams: Promise.resolve({ page: "2" }) }),
    );
    expect(new Set(visibleLabels(sessions, "session")).size).toBe(2);
  });

  it("calendar exception history pages without truncating the weekly editor", async () => {
    const first = renderToStaticMarkup(
      await MyCalendar({ params, searchParams: Promise.resolve({ page: "1" }) }),
    );
    const second = renderToStaticMarkup(
      await MyCalendar({ params, searchParams: Promise.resolve({ page: "2" }) }),
    );
    expect(new Set(visibleLabels(first, "exception")).size).toBe(25);
    expect(new Set(visibleLabels(second, "exception")).size).toBe(2);
    for (let day = 0; day < 7; day++) {
      expect(first).toContain(`name="day_${day}_enabled"`);
      expect(second).toContain(`name="day_${day}_enabled"`);
    }
  });

  it("literal product searches do not treat percent as a wildcard", async () => {
    const html = renderToStaticMarkup(
      await resolveRoute(Products, { params, searchParams: Promise.resolve({ q: `${prefix}%` }) }),
    );
    expect(html).toContain('data-state="empty"');
  });

  it("contact all includes spam, while open does not", async () => {
    const [spam] = await db
      .insert(contactMessages)
      .values({
        name: "Test",
        email: `${prefix}@example.com`,
        subject: `${prefix}-spam`,
        body: "spam",
        status: "spam",
        createdAt: stamp(99),
      })
      .returning();
    messageIds.push(spam!.id);
    const all = renderToStaticMarkup(
      await resolveRoute(Contact, { params, searchParams: Promise.resolve({ status: "all" }) }),
    );
    const open = renderToStaticMarkup(
      await resolveRoute(Contact, { params, searchParams: Promise.resolve({ status: "open" }) }),
    );
    expect(all).toContain(`${prefix}-spam`);
    expect(open).not.toContain(`${prefix}-spam`);
  });
});
