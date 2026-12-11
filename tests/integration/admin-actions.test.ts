import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/infrastructure/db/client";
import {
  products,
  productVariants,
  inventoryLevels,
  orders,
  jobs,
  bookings,
  users,
  newsletterSubscribers,
} from "@/infrastructure/db/schema";
import { eq, inArray, like } from "drizzle-orm";
import { catalogService } from "@/modules/catalog/service";
import { collaboratorService } from "@/modules/collaborators/service";

/**
 * Consolidated integration proofs for the ISS-117/ISS-116 admin actions on
 * the real PostgreSQL stack:
 *
 * - ISS-117 DASH-P1-AC-01 / ISS-116 PRMPT-AC-04: product action RBAC denials
 *   (collaborator + anonymous) and the catalog update round-trip (scalars
 *   update; omitted variants are deactivated, never deleted).
 * - ISS-117 DASH-P1-AC-02: order fulfill/cancel persistence + collaborator
 *   isolation on unassigned orders.
 * - ISS-117 DASH-P2-AC-01: session assign/reassign (active-collaborator-only).
 * - ISS-117 DASH-P3-AC-01: failed-job retry re-enqueues through the existing
 *   jobs service; failed record retained; non-failed jobs rejected.
 * - ISS-117 DASH-P3-AC-03: newsletter CSV export route streams text/csv for
 *   admins; 403 for collaborators/anonymous.
 *
 * NOTE: sessions are mocked at the auth-service boundary and `next/cache` is
 * stubbed. All admin-action tests live in ONE file on purpose: the vitest
 * forks pool runs with `isolate: false`, so multiple files mocking the same
 * module corrupt each other through the shared module registry (three
 * separate files were observed cross-triggering each other's mocks).
 */
const { getCurrentUserMock } = vi.hoisted(() => ({
  getCurrentUserMock: vi.fn(),
}));

vi.mock("@/modules/auth/service", () => ({
  getCurrentUser: getCurrentUserMock,
  getCurrentSessionToken: async () => null,
}));
vi.mock("next/cache", async () => (await import("../helpers/settings-cache-mock")).nextCacheMock);

import { updateProductAction, archiveProductAction } from "@/app/actions/admin";
import {
  revokeUserSessionsAction,
  revokeAllSessionsAction,
  updateOrderStatusAction,
  assignBookingAction,
  retryJobAction,
  updateBookingSessionStatusAction,
  saveCollaboratorAvailabilityAction,
} from "@/app/actions/portal";
import { GET as newsletterExportGet } from "@/app/[locale]/admin/newsletter/export/route";

function formData(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [key, value] of Object.entries(fields)) fd.set(key, value);
  return fd;
}

const ADMIN = {
  id: "00000000-0000-0000-0000-0000000000c1",
  email: "admin@example.com",
  role: "admin",
};
const COLLAB = {
  id: "00000000-0000-0000-0000-0000000000c2",
  email: "collaborator@example.com",
  role: "collaborator",
};

afterAll(() => {
  getCurrentUserMock.mockReset();
});

describe("Integration: product action RBAC + update flow (ISS-117 / ISS-116)", () => {
  it("rejects a collaborator calling updateProductAction", async () => {
    getCurrentUserMock.mockResolvedValue(COLLAB);
    await expect(
      updateProductAction(
        formData({
          productId: "00000000-0000-0000-0000-000000000002",
          locale: "en",
          title: "Hijacked",
          slug: "hijacked",
          variants: "[]",
        }),
      ),
    ).rejects.toThrow(/Forbidden: catalog:manage required/);
  });

  it("rejects a collaborator calling archiveProductAction", async () => {
    getCurrentUserMock.mockResolvedValue(COLLAB);
    await expect(
      archiveProductAction(formData({ productId: "some-id", locale: "en" })),
    ).rejects.toThrow(/Forbidden: catalog:manage required/);
  });

  it("rejects an anonymous caller", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    await expect(
      updateProductAction(
        formData({ productId: "x", locale: "en", title: "t", slug: "t", variants: "[]" }),
      ),
    ).rejects.toThrow(/Forbidden: catalog:manage required/);
  });

  it("updates scalars and deactivates (never deletes) variants", async () => {
    const slug = `actions-update-test-${Date.now()}`;
    let productId: string | null = null;

    try {
      const created = await catalogService.createProduct({
        title: "Actions Update Fixture",
        slug,
        description: "Created by the consolidated admin-actions integration fixture",
        variants: [
          {
            name: "Standard",
            sku: `SKU-ACT-${Date.now()}-A`,
            priceInCents: 5000,
            currency: "USD",
            initialStock: 10,
          },
          {
            name: "Deluxe",
            sku: `SKU-ACT-${Date.now()}-B`,
            priceInCents: 7500,
            currency: "USD",
            initialStock: 5,
          },
        ],
      });
      productId = created.id;

      const before = await db
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, productId));
      expect(before).toHaveLength(2);

      await catalogService.updateProduct(productId, {
        title: "Actions Update Fixture v2",
        slug,
        description: "Edited by the admin product edit screen",
        productType: "physical",
        isArchived: false,
        attributes: { Material: "Cotton" },
        categoryId: null,
        variants: [
          {
            id: before[0]!.id,
            name: "Standard",
            sku: before[0]!.sku,
            priceInCents: 5500,
            currency: "USD",
            compareAtPriceInCents: null,
            weightGrams: null,
            dimensionsJson: null,
            isActive: true,
            initialStock: 0,
          },
          // Deluxe omitted on purpose — must be deactivated, not deleted.
        ],
        options: [],
      });

      const after = await db
        .select()
        .from(productVariants)
        .where(eq(productVariants.productId, productId));
      expect(after).toHaveLength(2);

      const updated = await db.select().from(products).where(eq(products.id, productId)).limit(1);
      expect(updated[0]?.title).toBe("Actions Update Fixture v2");
      expect(updated[0]?.attributes).toEqual({ Material: "Cotton" });

      const std = after.find((v) => v.id === before[0]!.id);
      const deluxe = after.find((v) => v.id === before[1]!.id);
      expect(std?.priceInCents).toBe(5500);
      expect(deluxe?.isActive).toBe(false);
    } finally {
      if (productId) {
        const variants = await db
          .select({ id: productVariants.id })
          .from(productVariants)
          .where(eq(productVariants.productId, productId));
        if (variants.length > 0) {
          await db.delete(inventoryLevels).where(
            inArray(
              inventoryLevels.variantId,
              variants.map((v) => v.id),
            ),
          );
          await db.delete(productVariants).where(eq(productVariants.productId, productId));
        }
        await db.delete(products).where(eq(products.id, productId));
      }
    }
  });
});

describe("Integration: order status actions (ISS-117 DASH-P1-AC-02)", () => {
  const orderNumber = `ACT-ORD-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  let orderId: string;

  afterAll(async () => {
    if (orderId) {
      await db.delete(orders).where(eq(orders.id, orderId));
    }
  });

  it("persists fulfill and cancel transitions for an admin actor", async () => {
    const [order] = await db
      .insert(orders)
      .values({ orderNumber, status: "paid", subtotalInCents: 1000, totalInCents: 1000 })
      .returning({ id: orders.id });
    orderId = order!.id;

    getCurrentUserMock.mockResolvedValue(ADMIN);
    await updateOrderStatusAction(formData({ orderId, status: "fulfilled", locale: "en" }));
    let [row] = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    expect(row!.status).toBe("fulfilled");

    await updateOrderStatusAction(formData({ orderId, status: "cancelled", locale: "en" }));
    [row] = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    expect(row!.status).toBe("cancelled");
  });

  it("rejects a collaborator moving an order that is not assigned to them", async () => {
    getCurrentUserMock.mockResolvedValue(COLLAB);
    await expect(
      updateOrderStatusAction(formData({ orderId, status: "fulfilled" })),
    ).rejects.toThrow(/not assigned to this collaborator/i);

    const [row] = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, orderId))
      .limit(1);
    expect(row!.status).toBe("cancelled");
  });

  it("rejects an anonymous caller", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    await expect(
      updateOrderStatusAction(formData({ orderId, status: "fulfilled" })),
    ).rejects.toThrow(/Forbidden/i);
  });
});

describe("Integration: jobs retry re-enqueue (ISS-117 DASH-P3-AC-01)", () => {
  const jobTag = `act-retry-${Date.now()}`;

  afterAll(async () => {
    await db.delete(jobs).where(like(jobs.name, `%${jobTag}%`));
  });

  it("re-enqueues a failed job through the jobs service and keeps the failed record", async () => {
    const [failed] = await db
      .insert(jobs)
      .values({
        queue: "notifications",
        name: `${jobTag}-generate`,
        payload: { orderId: "00000000-0000-0000-0000-0000000000ff" },
        status: "failed",
        attempts: 3,
        maxAttempts: 3,
        lastError: "boom",
      })
      .returning({ id: jobs.id });
    expect(failed).toBeDefined();

    getCurrentUserMock.mockResolvedValue(ADMIN);
    await retryJobAction(formData({ jobId: failed!.id }));

    const retries = await db
      .select()
      .from(jobs)
      .where(eq(jobs.name, `${jobTag}-generate`));
    expect(retries).toHaveLength(2);

    const original = retries.find((j) => j.id === failed!.id);
    const fresh = retries.find((j) => j.id !== failed!.id);
    expect(original!.status).toBe("failed");
    expect(original!.lastError).toBe("boom");
    expect(fresh!.status).toBe("pending");
    expect(fresh!.queue).toBe("notifications");
    expect(fresh!.payload).toEqual({ orderId: "00000000-0000-0000-0000-0000000000ff" });
    expect(fresh!.attempts).toBe(0);
    expect(fresh!.maxAttempts).toBe(3);
  });

  it("rejects retrying a job that is not failed", async () => {
    const [pending] = await db
      .insert(jobs)
      .values({
        queue: "notifications",
        name: `${jobTag}-pending`,
        payload: {},
        status: "pending",
      })
      .returning({ id: jobs.id });

    getCurrentUserMock.mockResolvedValue(ADMIN);
    await expect(retryJobAction(formData({ jobId: pending!.id }))).rejects.toThrow(
      /Only failed jobs can be retried/i,
    );
  });

  it("denies collaborators and anonymous callers", async () => {
    const [failed] = await db
      .insert(jobs)
      .values({
        queue: "notifications",
        name: `${jobTag}-denied`,
        payload: {},
        status: "failed",
        attempts: 3,
        maxAttempts: 3,
      })
      .returning({ id: jobs.id });

    getCurrentUserMock.mockResolvedValue(COLLAB);
    await expect(retryJobAction(formData({ jobId: failed!.id }))).rejects.toThrow(/Forbidden/i);

    getCurrentUserMock.mockResolvedValue(null);
    await expect(retryJobAction(formData({ jobId: failed!.id }))).rejects.toThrow(/Forbidden/i);

    const [row] = await db
      .select({ status: jobs.status })
      .from(jobs)
      .where(eq(jobs.id, failed!.id))
      .limit(1);
    expect(row!.status).toBe("failed");
  });
});

describe("Integration: session assignment (ISS-117 DASH-P2-AC-01)", () => {
  const stamp = `${Date.now()}`;
  let collaboratorAId: string;
  let collaboratorBId: string;
  let customerId: string;
  let bookingId: string;
  const bookingIds: string[] = [];

  afterEach(async () => {
    if (bookingIds.length > 0) {
      await db.delete(bookings).where(inArray(bookings.id, bookingIds));
      bookingIds.length = 0;
    }
  });

  afterAll(async () => {
    const ids = [collaboratorAId, collaboratorBId, customerId].filter(Boolean);
    if (ids.length > 0) {
      await db.delete(users).where(inArray(users.id, ids));
    }
  });

  async function insertUser(role: "collaborator" | "customer") {
    const [user] = await db
      .insert(users)
      .values({
        email: `${role}-${stamp}-${Math.random().toString(36).slice(2, 7)}@test.local`,
        role,
      })
      .returning({ id: users.id });
    return user!.id;
  }

  it("reassigns a session to another active collaborator", async () => {
    collaboratorAId = await insertUser("collaborator");
    collaboratorBId = await insertUser("collaborator");
    customerId = await insertUser("customer");

    const now = new Date();
    const [booking] = await db
      .insert(bookings)
      .values({
        bookingNumber: `BK-ACT-${stamp}`,
        collaboratorId: collaboratorAId,
        scheduledStartAt: now,
        scheduledEndAt: new Date(now.getTime() + 30 * 60 * 1000),
        status: "confirmed",
        customerEmail: `guest-${stamp}@test.local`,
      })
      .returning({ id: bookings.id });
    bookingId = booking!.id;
    bookingIds.push(bookingId);

    getCurrentUserMock.mockResolvedValue(ADMIN);
    await assignBookingAction(formData({ bookingId, collaboratorId: collaboratorBId }));

    const [row] = await db
      .select({ collaboratorId: bookings.collaboratorId })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    expect(row!.collaboratorId).toBe(collaboratorBId);
  });

  it("returns an inline conflict when reassignment overlaps another active session", async () => {
    const startsAt = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000);
    const endsAt = new Date(startsAt.getTime() + 30 * 60 * 1000);
    const [existing] = await db
      .insert(bookings)
      .values({
        bookingNumber: `BK-ACT-OTHER-${stamp}`,
        collaboratorId: collaboratorBId,
        scheduledStartAt: startsAt,
        scheduledEndAt: endsAt,
        status: "confirmed",
      })
      .returning({ id: bookings.id });
    const [candidate] = await db
      .insert(bookings)
      .values({
        bookingNumber: `BK-ACT-CANDIDATE-${stamp}`,
        collaboratorId: collaboratorAId,
        scheduledStartAt: startsAt,
        scheduledEndAt: endsAt,
        status: "confirmed",
      })
      .returning({ id: bookings.id });
    bookingIds.push(existing!.id, candidate!.id);

    getCurrentUserMock.mockResolvedValue(ADMIN);
    await expect(
      assignBookingAction(formData({ bookingId: candidate!.id, collaboratorId: collaboratorBId })),
    ).resolves.toBe("booking_conflict");

    const [unchanged] = await db
      .select({ collaboratorId: bookings.collaboratorId })
      .from(bookings)
      .where(eq(bookings.id, candidate!.id))
      .limit(1);
    expect(unchanged!.collaboratorId).toBe(collaboratorAId);
  });

  it("refuses to assign a session to a non-collaborator", async () => {
    getCurrentUserMock.mockResolvedValue(ADMIN);
    await expect(
      assignBookingAction(formData({ bookingId, collaboratorId: customerId })),
    ).rejects.toThrow(/active collaborator/i);
  });

  it("denies anonymous callers", async () => {
    getCurrentUserMock.mockResolvedValue(null);
    await expect(
      assignBookingAction(formData({ bookingId, collaboratorId: collaboratorBId })),
    ).rejects.toThrow(/Forbidden/i);
  });
});

describe("Integration: newsletter CSV export route (ISS-117 DASH-P3-AC-03)", () => {
  const domain = `act-csv-${Date.now()}.test`;

  afterAll(async () => {
    await db.delete(newsletterSubscribers).where(like(newsletterSubscribers.email, `%@${domain}`));
  });

  it("streams text/csv with the subscriber rows for an admin", async () => {
    await db
      .insert(newsletterSubscribers)
      .values({ email: `admin-view@${domain}`, source: "footer" });

    getCurrentUserMock.mockResolvedValue(ADMIN);
    const response = await newsletterExportGet(
      new Request("http://localhost:3000/en/admin/newsletter/export"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toContain("text/csv");
    expect(response.headers.get("Content-Disposition")).toContain("attachment");

    // ISS-127 AC-07: the export carries the consent audit columns, not just
    // the address and the creation date.
    const body = await response.text();
    expect(
      body.startsWith(
        "email,source,status,consent_version,subscribed_at,unsubscribed_at,created_at\r\n",
      ),
    ).toBe(true);
    expect(body).toContain(`admin-view@${domain}`);
  });

  it("returns 403 for collaborators and anonymous callers", async () => {
    const request = () => new Request("http://localhost:3000/en/admin/newsletter/export");
    getCurrentUserMock.mockResolvedValue(COLLAB);
    expect((await newsletterExportGet(request())).status).toBe(403);

    getCurrentUserMock.mockResolvedValue(null);
    expect((await newsletterExportGet(request())).status).toBe(403);
  });
});

describe("Integration: booking status transitions enforce the state machine (F7)", () => {
  const stamp = `f7-${Date.now()}`;
  let collaboratorId: string;
  const bookingIds: string[] = [];

  async function insertConfirmedBooking(startsAt: Date): Promise<string> {
    const [booking] = await db
      .insert(bookings)
      .values({
        bookingNumber: `BK-F7-${stamp}-${bookingIds.length}`,
        collaboratorId,
        scheduledStartAt: startsAt,
        scheduledEndAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
        status: "confirmed",
        customerEmail: `guest-f7-${stamp}-${bookingIds.length}@test.local`,
      })
      .returning({ id: bookings.id });
    bookingIds.push(booking!.id);
    return booking!.id;
  }

  beforeAll(async () => {
    const [user] = await db
      .insert(users)
      .values({ email: `collab-f7-${stamp}@test.local`, role: "collaborator" })
      .returning({ id: users.id });
    collaboratorId = user!.id;
  });

  afterEach(async () => {
    if (bookingIds.length > 0) {
      await db.delete(bookings).where(inArray(bookings.id, bookingIds));
      bookingIds.length = 0;
    }
  });

  afterAll(async () => {
    if (collaboratorId) {
      await db.delete(users).where(eq(users.id, collaboratorId));
    }
  });

  function collabActor() {
    getCurrentUserMock.mockResolvedValue({
      id: collaboratorId,
      email: `collab-f7-${stamp}@test.local`,
      role: "collaborator",
    });
  }

  it("lets a collaborator complete a confirmed session", async () => {
    const bookingId = await insertConfirmedBooking(new Date());
    collabActor();
    await updateBookingSessionStatusAction(formData({ bookingId, status: "completed" }));
    const [row] = await db
      .select({ status: bookings.status })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    expect(row!.status).toBe("completed");
  });

  it("denies a collaborator cancelling, leaving the row unchanged", async () => {
    const bookingId = await insertConfirmedBooking(new Date());
    collabActor();
    await expect(
      updateBookingSessionStatusAction(formData({ bookingId, status: "cancelled" })),
    ).rejects.toThrow(/completed or no_show/i);
    const [row] = await db
      .select({ status: bookings.status })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    expect(row!.status).toBe("confirmed");
  });

  it("allows no_show only after the 10-minute grace period", async () => {
    const past = await insertConfirmedBooking(new Date(Date.now() - 60 * 60 * 1000));
    const now = await insertConfirmedBooking(new Date());

    collabActor();
    await updateBookingSessionStatusAction(formData({ bookingId: past, status: "no_show" }));
    const [pastRow] = await db
      .select({ status: bookings.status })
      .from(bookings)
      .where(eq(bookings.id, past))
      .limit(1);
    expect(pastRow!.status).toBe("no_show");

    await expect(
      updateBookingSessionStatusAction(formData({ bookingId: now, status: "no_show" })),
    ).rejects.toThrow(/10 minutes past scheduled start/i);
    const [nowRow] = await db
      .select({ status: bookings.status })
      .from(bookings)
      .where(eq(bookings.id, now))
      .limit(1);
    expect(nowRow!.status).toBe("confirmed");
  });

  it("rejects a status string outside the enum", async () => {
    const bookingId = await insertConfirmedBooking(new Date());
    collabActor();
    await expect(
      updateBookingSessionStatusAction(formData({ bookingId, status: "exploded" })),
    ).rejects.toThrow(/Invalid booking status/i);
  });

  it("returns an inline conflict when activation overlaps another active session", async () => {
    const startsAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
    await insertConfirmedBooking(startsAt);
    const [cancelled] = await db
      .insert(bookings)
      .values({
        bookingNumber: `BK-F7-CANCELLED-${stamp}`,
        collaboratorId,
        scheduledStartAt: startsAt,
        scheduledEndAt: new Date(startsAt.getTime() + 30 * 60 * 1000),
        status: "cancelled",
      })
      .returning({ id: bookings.id });
    bookingIds.push(cancelled!.id);

    getCurrentUserMock.mockResolvedValue(ADMIN);
    await expect(
      updateBookingSessionStatusAction(formData({ bookingId: cancelled!.id, status: "confirmed" })),
    ).resolves.toBe("booking_conflict");

    const [unchanged] = await db
      .select({ status: bookings.status })
      .from(bookings)
      .where(eq(bookings.id, cancelled!.id))
      .limit(1);
    expect(unchanged!.status).toBe("cancelled");
  });

  it("lets an admin cancel any session (unrestricted)", async () => {
    const bookingId = await insertConfirmedBooking(new Date());
    getCurrentUserMock.mockResolvedValue(ADMIN);
    await updateBookingSessionStatusAction(formData({ bookingId, status: "cancelled" }));
    const [row] = await db
      .select({ status: bookings.status })
      .from(bookings)
      .where(eq(bookings.id, bookingId))
      .limit(1);
    expect(row!.status).toBe("cancelled");
  });
});

/**
 * ISS-203 follow-up (PR #134 review): the availability guard must be proven
 * through the *action*, not by comparing two reads with no save between them.
 *
 * `replaceWeeklyAvailability` deletes every row of a collaborator and then
 * inserts what it is given. The action therefore parses and validates all seven
 * days before calling it. This test drives the real action with a bad `25:00`
 * and asserts the stored schedule is byte-identical afterwards — if the
 * `invalidDays` guard is removed, the DELETE happens and the schedule is lost.
 */
describe("Integration: collaborator availability save guard", () => {
  it("preserves the stored schedule when the submitted form is invalid", async () => {
    const actor = await db
      .insert(users)
      .values({ email: `availability-guard-${Date.now()}@merchant.test`, role: "collaborator" })
      .returning();
    const collaboratorId = actor[0]!.id;

    // A known-good schedule to protect.
    await collaboratorService.replaceWeeklyAvailability(collaboratorId, [
      { dayOfWeek: 1, startMinutes: 540, endMinutes: 1020, isActive: true },
      { dayOfWeek: 3, startMinutes: 600, endMinutes: 900, isActive: true },
    ]);
    const scheduleOf = async () =>
      (await collaboratorService.getWeeklyAvailability(collaboratorId)).map((w) => [
        w.dayOfWeek,
        w.startMinutes,
        w.endMinutes,
      ]);
    const before = await scheduleOf();
    expect(before).toHaveLength(2);

    getCurrentUserMock.mockResolvedValue({ ...COLLAB, id: collaboratorId });

    // Wednesday (day_3) carries an impossible clock time.
    const fd = formData({});
    for (const day of [1, 2, 3, 4, 5, 6, 7]) {
      fd.set(`day_${day}_enabled`, day === 1 || day === 3 ? "on" : "");
      fd.set(`day_${day}_start`, day === 3 ? "25:00" : day === 1 ? "09:00" : "10:00");
      fd.set(`day_${day}_end`, day === 1 ? "17:00" : "15:00");
    }

    await expect(saveCollaboratorAvailabilityAction(fd)).rejects.toThrow(/Invalid availability/);

    // Nothing was deleted: the guard threw before any write.
    expect(await scheduleOf()).toEqual(before);

    // And the same action still saves a valid form, so the guard is not simply
    // refusing everything.
    const good = formData({});
    for (const day of [1, 2, 3, 4, 5, 6, 7]) {
      good.set(`day_${day}_enabled`, day === 2 ? "on" : "");
      good.set(`day_${day}_start`, "08:00");
      good.set(`day_${day}_end`, "12:30");
    }
    await saveCollaboratorAvailabilityAction(good);
    expect(await scheduleOf()).toEqual([[2, 480, 750]]);

    await db.delete(users).where(eq(users.id, collaboratorId));
  });
});

describe("Session revocation server action authorization", () => {
  it("rejects collaborator and anonymous callers for both actions", async () => {
    for (const actor of [COLLAB, null]) {
      getCurrentUserMock.mockResolvedValue(actor);
      await expect(
        revokeUserSessionsAction(formData({ userId: "00000000-0000-0000-0000-000000000001" })),
      ).rejects.toThrow(/users:manage/);
      await expect(revokeAllSessionsAction()).rejects.toThrow(/users:manage/);
    }
  });
});
