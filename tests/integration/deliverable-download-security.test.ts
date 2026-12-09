import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from "vitest";
import { inArray } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { runtimeDatabaseUrl } from "@/infrastructure/db/urls";
import { deliverables, orders, users } from "@/infrastructure/db/schema";
import { createAuthorizedDownloadUrl } from "@/modules/deliverables/download";
import { issueOrderProof } from "@/modules/orders/order-proof";
import { storageService } from "@/modules/storage/service";

// Real database joins and ownership policy; the signer is deliberately stubbed.
// This does not prove bucket privacy or a real provider's behavior.
const userA = randomUUID();
const userB = randomUUID();
const ownedOrder = randomUUID();
const guestOrder = randomUUID();
const ownedItem = randomUUID();
const legacyItem = randomUUID();
const guestItem = randomUUID();
const mismatchItem = randomUUID();
const skippedItem = randomUUID();
const itemIds = [ownedItem, legacyItem, guestItem, mismatchItem, skippedItem];
const orderIds = [ownedOrder, guestOrder];
const userIds = [userA, userB];
const actorA = { id: userA, role: "customer" };
const actorB = { id: userB, role: "customer" };
let inserted = false;
let signer: MockInstance<typeof storageService.getSignedDownloadUrl>;

describe("deliverable authorization against real PostgreSQL", () => {
  beforeAll(async () => {
    const url = new URL(runtimeDatabaseUrl());
    if (
      process.env.NODE_ENV === "production" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    ) {
      throw new Error("Security fixture requires a local development database");
    }
    await db.insert(users).values(userIds.map((id) => ({ id, email: `${id}@example.test` })));
    inserted = true;
    await db.insert(orders).values([
      {
        id: ownedOrder,
        orderNumber: `TEST-${ownedOrder}`,
        userId: userA,
        subtotalInCents: 1,
        totalInCents: 1,
      },
      {
        id: guestOrder,
        orderNumber: `TEST-${guestOrder}`,
        guestEmail: "guest@example.test",
        subtotalInCents: 1,
        totalInCents: 1,
      },
    ]);
    await db.insert(deliverables).values([
      {
        id: ownedItem,
        orderId: ownedOrder,
        userId: userA,
        title: "owned",
        storagePath: "owned",
        fileSize: 1,
      },
      {
        id: legacyItem,
        orderId: ownedOrder,
        userId: null,
        title: "legacy",
        storagePath: "legacy",
        fileSize: 1,
      },
      {
        id: guestItem,
        orderId: guestOrder,
        userId: null,
        title: "guest",
        storagePath: "guest",
        fileSize: 1,
      },
      {
        id: mismatchItem,
        orderId: ownedOrder,
        userId: userB,
        title: "mismatch",
        storagePath: "mismatch",
        fileSize: 1,
      },
      {
        id: skippedItem,
        orderId: ownedOrder,
        userId: userA,
        title: "skipped",
        storagePath: "skipped",
        fileSize: 1,
        metadata: { skipped: true },
      },
    ]);
    signer = vi
      .spyOn(storageService, "getSignedDownloadUrl")
      .mockResolvedValue("synthetic-signed-url");
  });

  beforeEach(() => signer?.mockClear());

  afterAll(async () => {
    signer?.mockRestore();
    if (inserted) {
      await db.delete(deliverables).where(inArray(deliverables.id, itemIds));
      await db.delete(orders).where(inArray(orders.id, orderIds));
      await db.delete(users).where(inArray(users.id, userIds));
    }
  });

  it("allows the order owner, including legacy null-user records", async () => {
    expect(await createAuthorizedDownloadUrl(ownedItem, actorA)).toBe("synthetic-signed-url");
    expect(await createAuthorizedDownloadUrl(legacyItem, actorA)).toBe("synthetic-signed-url");
    expect(signer).toHaveBeenCalledTimes(2);
  });

  it("denies other users, invalid ids, mismatches and skipped records without signing", async () => {
    expect(await createAuthorizedDownloadUrl(ownedItem, actorB)).toBeNull();
    expect(await createAuthorizedDownloadUrl(legacyItem, actorB)).toBeNull();
    expect(
      await createAuthorizedDownloadUrl(mismatchItem, { id: userB, role: "admin" }),
    ).toBeNull();
    expect(await createAuthorizedDownloadUrl(skippedItem, actorA)).toBeNull();
    expect(await createAuthorizedDownloadUrl(randomUUID(), actorA)).toBeNull();
    expect(await createAuthorizedDownloadUrl("invalid", actorA)).toBeNull();
    expect(signer).not.toHaveBeenCalled();
  });

  it("authorizes a valid proof for this guest order, including after sign-in", async () => {
    expect(await createAuthorizedDownloadUrl(guestItem, null)).toBeNull();
    expect(
      await createAuthorizedDownloadUrl(guestItem, null, issueOrderProof(ownedOrder)),
    ).toBeNull();
    // The order page accepts the proof for a signed-in caller, so the action
    // must too. It only authorizes the guest order.
    expect(await createAuthorizedDownloadUrl(guestItem, actorB, issueOrderProof(guestOrder))).toBe(
      "synthetic-signed-url",
    );
    expect(signer).toHaveBeenCalledOnce();
    // The same proof must never open an account-owned order.
    expect(
      await createAuthorizedDownloadUrl(ownedItem, actorB, issueOrderProof(ownedOrder)),
    ).toBeNull();
    expect(await createAuthorizedDownloadUrl(guestItem, null, issueOrderProof(guestOrder))).toBe(
      "synthetic-signed-url",
    );
    expect(signer).toHaveBeenCalledTimes(2);
  });
});
