import { randomUUID } from "node:crypto";
import { and, eq, like, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDisposableDatabase } from "../helpers/disposable-database";
import * as schema from "@/infrastructure/db/schema";
import type { DrizzleTx } from "@/infrastructure/db/client";
import {
  adminAuditLog,
  appSettings,
  inventoryLevels,
  productImages,
  products,
  productVariants,
  users,
} from "@/infrastructure/db/schema";
import { findHeroChoice, listHeroChoices, loadHomeProducts } from "@/modules/catalog/featured";
import { CONFIGURATION_KEY, HERO_PRODUCT_KEY } from "@/modules/settings/registry";
import { getHeroProductId, updateSettings } from "@/modules/settings/service";
import type { CurrentUser } from "@/modules/auth/service";

// Isolate the whole catalog (including the no-settings-row race) from seeds and from
// tests that depend on normal checkout fixtures in the shared local database.
let fixture: Awaited<ReturnType<typeof createDisposableDatabase>>;
let db: typeof fixture.connection;
let admin: CurrentUser;

beforeAll(async () => {
  fixture = await createDisposableDatabase();
  await fixture.migrateThrough();
  db = fixture.connection;
});

beforeEach(async () => {
  await db.delete(products).where(like(products.slug, "lite-%"));
  await db.delete(appSettings).where(eq(appSettings.key, CONFIGURATION_KEY));
  admin = { id: randomUUID(), role: "admin", email: `${randomUUID()}@example.test` };
  await db.insert(users).values(admin);
});

afterAll(async () => {
  await fixture?.close();
});

interface Offer {
  price?: number;
  was?: number | null;
  stock?: number | null;
  currency?: string;
  active?: boolean;
}

async function variant(productId: string, offer: Offer, order = 0) {
  const { price = 1000, was, currency = "USD", stock = 2, active = true } = offer;
  const id = randomUUID();
  await db.insert(productVariants).values({
    id,
    productId,
    sku: id,
    name: "Standard",
    priceInCents: price,
    compareAtPriceInCents: was,
    currency,
    isActive: active,
    createdAt: new Date(order * 1000),
  });
  if (stock !== null) {
    await db
      .insert(inventoryLevels)
      .values({ variantId: id, totalStock: stock, availableStock: stock });
  }
  return id;
}

async function product(name: string, offer: Offer = {}, order = 0) {
  const id = randomUUID();
  await db.insert(products).values({
    id,
    slug: `lite-${name}`,
    title: name,
    description: `About ${name}`,
    metadata: { internal: "private" },
    createdAt: new Date(order * 1000),
  });
  return { id, variantId: await variant(id, offer) };
}

function save(value: string, expected = "auto", actor: CurrentUser | null = admin) {
  return updateSettings({
    actor,
    changes: { [HERO_PRODUCT_KEY]: value },
    expectedHeroProductId: expected,
    database: db,
  });
}

const audits = () =>
  db
    .select()
    .from(adminAuditLog)
    .where(
      and(eq(adminAuditLog.actorUserId, admin.id), eq(adminAuditLog.entityId, HERO_PRODUCT_KEY)),
    );

describe("Bune Lite · live offers", () => {
  it("ranks monetary savings before limiting, not percentage, recency or the largest secondary-variant cut", async () => {
    const best = await product("first", { price: 90000, was: 100000 }); // 10% but saves 10000
    await product("second", { price: 500, was: 1000 }, 10); // 50% but saves 500
    const tie1 = await product("tie-one", { was: 1300 }, 8);
    const tie2 = await product("tie-two", { was: 1300 }, 8);
    await product("older-tie", { was: 1300 }, 7);
    const pin = await product("newest", { was: 1000 }, 100);
    await variant(pin.id, { price: 1, was: 500000 }, 1);
    const { hero, grid } = await loadHomeProducts("auto", db);
    expect(grid.map((p) => p.id)).toEqual([
      best.id,
      expect.any(String),
      ...[tie1.id, tie2.id].sort().reverse(),
    ]);
    expect(grid[1]?.title).toBe("second");
    expect(hero).toEqual(grid[0]);
    const manual = await loadHomeProducts(pin.id, db);
    expect(manual.hero).toMatchObject({ id: pin.id, priceInCents: 1000 });
    expect(manual.grid).toEqual(grid);
    // An in-grid pin must not count twice or shift the tie at the cutoff.
    expect(await loadHomeProducts(tie1.id.toUpperCase(), db)).toEqual({
      grid,
      hero: grid.find((row) => row.id === tie1.id),
    });
    expect((await loadHomeProducts("not-a-uuid", db)).hero).toEqual(hero);
  });

  it("keeps missing, equal and lower comparisons at zero, filling remaining places newest first", async () => {
    await product("discount", { was: 1001 });
    await product("equal", { was: 1000 }, 1);
    await product("lower", { was: 999 }, 2);
    await product("null", { was: null }, 3);
    const { grid } = await loadHomeProducts("auto", db);
    expect(grid.map((p) => p.title)).toEqual(["discount", "null", "lower", "equal"]);
  });

  it("selects a single eligible currency before ordering; a pin never changes that currency", async () => {
    const usd = await product("usd", { was: 90000 });
    await product("cad", { currency: "CAD", was: 1100 });
    await product("euro", { currency: "EUR", was: 4400 });
    await product("unavailable-peso", { currency: "MXN", stock: 0 });
    expect((await loadHomeProducts("auto", db)).grid.map((p) => p.currency)).toEqual(["CAD"]);
    await product("peso", { currency: "MXN", was: 1020 });
    const { hero, grid } = await loadHomeProducts(usd.id, db);
    expect(hero?.currency).toBe("USD");
    expect(grid.map((p) => p.currency)).toEqual(["MXN"]);
    expect((await loadHomeProducts("auto", db)).hero).toEqual(grid[0]);
  });

  it("excludes unavailable display variants from search, save and both storefront placements", async () => {
    const archived = await product("archived");
    await db.update(products).set({ isArchived: true }).where(eq(products.id, archived.id));
    const retired = await product("inactive", { active: false, was: 90000 });
    const empty = await product("empty", { stock: 0 });
    await variant(empty.id, { stock: 4 }, 1);
    await product("missing-inventory", { stock: null });
    await product("unsupported", { currency: "ZZZ" });
    await product("invalid-price", { price: -1 });
    await db.insert(products).values({ title: "No variant", slug: "lite-no-variant" });
    expect(await listHeroChoices("", 1, db)).toEqual({ choices: [], hasNext: false });
    expect(await loadHomeProducts(archived.id, db)).toEqual({ grid: [], hero: null });
    await expect(save(empty.id)).rejects.toMatchObject({ code: "invalid" });
    expect(await getHeroProductId(db)).toBe("auto");
    await variant(retired.id, { price: 400, stock: 5 }, 2);
    expect((await loadHomeProducts("auto", db)).hero).toMatchObject({
      id: retired.id,
      priceInCents: 400,
      availableStock: 5,
    });
  });

  it("excludes legacy blank titles before picking, validating a pin and limiting the grid", async () => {
    const real = [];
    for (const name of ["a", "b", "c", "d"]) {
      real.push(await product(name, { was: 2000 - real.length }));
    }
    const title = "Cámara  portátil";
    await db.update(products).set({ title }).where(eq(products.id, real[0]!.id));

    const blanks = ["", "  ", "\t", "\r\n", "\u00a0", " \n\t\u00a0", "\u2007\u202f", "\ufeff"];
    for (const [index, blank] of blanks.entries()) {
      const { id } = await product(`blank-${index}`, { was: 99999 }, index + 1);
      await db.update(products).set({ title: blank }).where(eq(products.id, id));
      expect(await findHeroChoice(id, db)).toBeUndefined();
      await expect(save(id)).rejects.toMatchObject({ code: "invalid" });
      const { hero, grid } = await loadHomeProducts(id, db);
      expect(hero?.title).toBe(title);
      expect(grid.map((item) => item.id)).toEqual(real.map((item) => item.id));
    }
    expect((await listHeroChoices("blank", 1, db)).choices).toEqual([]);
    expect((await listHeroChoices("", 1, db)).choices).toHaveLength(4);
    expect(await audits()).toEqual([]);
  });

  it("projects only owned covers ordered by position and ID, not storage keys, external URLs or metadata", async () => {
    const { id } = await product("cover");
    const [first, second] = [randomUUID(), randomUUID()].sort();
    await db.insert(productImages).values([
      { productId: id, url: "https://example.test/photo.jpg", sortOrder: 0 },
      { productId: id, url: `products/${randomUUID()}/private.jpg`, sortOrder: 1 },
      { productId: id, id: second, url: `products/${id}/private2.jpg`, sortOrder: 2 },
      {
        productId: id,
        id: first,
        url: `products/${id}/private1.jpg`,
        altText: "Owned",
        sortOrder: 2,
      },
    ]);
    const { hero } = await loadHomeProducts("auto", db);
    expect(hero).toMatchObject({
      thumbnailUrl: `/api/v1/products/${id}/images/${first}`,
      thumbnailAlt: "Owned",
    });
    expect(JSON.stringify(hero)).not.toMatch(/private|metadata|example\.test|\.jpg/);
    await db.delete(productImages).where(eq(productImages.productId, id));
    expect((await loadHomeProducts(id, db)).hero).toMatchObject({ id, thumbnailUrl: null });
  });

  it("pages the selector, searches title and slug literally, and can find the pin beyond page one", async () => {
    for (let i = 0; i < 26; i++) await product(`sample-${String(i).padStart(2, "0")}`);
    const first = await listHeroChoices("SAMPLE", 1, db);
    expect(first.hasNext).toBe(true);
    expect(first.choices).toHaveLength(25);
    const next = await listHeroChoices("sample", 2, db);
    expect(next.hasNext).toBe(false);
    expect(next.choices.map((p) => p.slug)).toEqual(["lite-sample-25"]);
    const id = next.choices[0]!.id;
    await db.update(products).set({ title: "100%_Off" }).where(eq(products.id, id));
    for (const q of ["lite-sample-25", "%_", "100%_off"]) {
      expect((await listHeroChoices(q, 1, db)).choices).toEqual([await findHeroChoice(id, db)]);
    }
  });
});

async function waitForBlockedSession(blocker: number) {
  await expect
    .poll(
      async () => {
        const waiting = await fixture.client`select pid from pg_stat_activity
        where datname = current_database() and ${blocker}::int = any(pg_blocking_pids(pid))`;
        return waiting.length;
      },
      { timeout: 4000 },
    )
    .toBe(1);
}

it.each(["restock", "depletion", "archive", "price cut"])(
  "reads the grid and out-of-grid pin in one snapshot during a concurrent %s",
  async (change) => {
    const restock = change === "restock";
    const pin = await product("pin", { stock: restock ? 0 : 2, was: 1100 });
    if (!restock) {
      for (const name of ["a", "b", "c", "d"]) await product(name, { was: 1500 });
    }
    const before = await loadHomeProducts(pin.id, db);
    expect(before.grid).toHaveLength(restock ? 0 : 4);
    expect(before.grid.some((row) => row.id === pin.id)).toBe(false);
    expect(before.hero?.id).toBe(restock ? undefined : pin.id);

    // The reader's temporary view pauses its first SELECT *after* PostgreSQL
    // takes the snapshot. OFFSET 0 keeps the planner from pushing stock filters
    // ahead of the barrier. The editor writes the underlying tables normally.
    const statements: string[] = [];
    const reader = postgres(fixture.url, {
      max: 1,
      debug: (_, query) => statements.push(query),
    });
    try {
      await reader`create temporary view products as
        select p.* from public.products p cross join (select pg_advisory_xact_lock(27)) barrier offset 0`;
      statements.length = 0;
      const { pending } = await fixture.client.begin(async (editor) => {
        const [lock] = await editor`select pg_backend_pid() as pid, pg_advisory_xact_lock(27)`;
        const pending = Promise.allSettled([loadHomeProducts(pin.id, drizzle(reader, { schema }))]);
        await waitForBlockedSession(lock!.pid);
        if (change === "archive") {
          await editor`update products set is_archived=true where id=${pin.id}`;
        } else if (change === "price cut") {
          await editor`update product_variants set price_in_cents=100 where id=${pin.variantId}`;
        } else {
          const stock = restock ? 2 : 0;
          await editor`update inventory_levels set total_stock=${stock}, available_stock=${stock}
            where variant_id=${pin.variantId}`;
        }
        return { pending };
      });
      expect(await pending).toEqual([{ status: "fulfilled", value: before }]);
      expect(statements).toHaveLength(1);
    } finally {
      await reader.end({ timeout: 2 });
    }
    const fresh = await loadHomeProducts(pin.id, db);
    expect(fresh.hero).toEqual(fresh.grid[0]);
    if (restock || change === "price cut") {
      expect(fresh.hero).toMatchObject({ id: pin.id, priceInCents: restock ? 1000 : 100 });
    } else {
      expect(fresh.grid).toEqual(before.grid);
    }
  },
);

describe.each(["archive", "stock depletion"])("Bune Lite · hero save vs %s", (change) => {
  async function withdraw(tx: DrizzleTx, item: Awaited<ReturnType<typeof product>>) {
    if (change === "archive") {
      await tx.update(products).set({ isArchived: true }).where(eq(products.id, item.id));
    } else {
      await tx
        .update(inventoryLevels)
        .set({ totalStock: 0, availableStock: 0 })
        .where(eq(inventoryLevels.variantId, item.variantId));
    }
  }

  it("honors the pin until the catalog edit commits, then falls back without rewriting it", async () => {
    const top = await product("top", { was: 2000 });
    const pin = await product("pin");
    await db.transaction(async (editor) => {
      await withdraw(editor, pin);
      // A different session still sees the last committed, eligible product.
      await save(pin.id);
      const during = await loadHomeProducts(await getHeroProductId(db), db);
      expect(during.hero?.id).toBe(pin.id);
    });
    const stored = await getHeroProductId(db);
    expect(stored).toBe(pin.id);
    const fresh = await loadHomeProducts(stored, db);
    expect(fresh.hero?.id).toBe(top.id);
    expect(fresh.grid.map((p) => p.id)).toEqual([top.id]);
    expect(await audits()).toHaveLength(1);
  });

  it("rejects a pending save if the catalog edit commits before validation", async () => {
    const top = await product("top", { was: 2000 });
    const pin = await product("pin");
    await db.insert(appSettings).values({ key: CONFIGURATION_KEY, value: {} });
    const { pending } = await db.transaction(async (editor) => {
      const [lock] = await editor
        .select({ pid: sql<number>`pg_backend_pid()` })
        .from(appSettings)
        .where(eq(appSettings.key, CONFIGURATION_KEY))
        .for("update");
      // Observe the waiting session rather than guessing the order with sleeps.
      // Drain the save only after releasing the configuration lock at commit.
      const pending = Promise.allSettled([save(pin.id)]);
      await waitForBlockedSession(lock!.pid);
      await withdraw(editor, pin);
      return { pending };
    });
    expect(await pending).toMatchObject([{ status: "rejected", reason: { code: "invalid" } }]);
    expect(await getHeroProductId(db)).toBe("auto");
    expect((await loadHomeProducts("auto", db)).hero?.id).toBe(top.id);
    expect(await audits()).toEqual([]);
  });
});

describe("Bune Lite · audited configuration", () => {
  it("rejects forged, mixed, missing, archived and unauthorized selections atomically", async () => {
    const { id } = await product("not-public");
    for (const actor of [
      null,
      { ...admin, role: "customer" as const },
      { ...admin, role: "collaborator" as const },
    ]) {
      await expect(save(id, "auto", actor)).rejects.toMatchObject({ code: "forbidden" });
    }
    await expect(
      updateSettings({
        actor: admin,
        database: db,
        expectedHeroProductId: "auto",
        changes: { [HERO_PRODUCT_KEY]: id, "llm.dailyTokenBudget": "20" },
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await db.update(products).set({ isArchived: true }).where(eq(products.id, id));
    for (const value of [id, randomUUID(), "", "../fake", "auto,auto"]) {
      await expect(save(value)).rejects.toMatchObject({ code: "invalid" });
    }
    await expect(save("auto", "bad")).rejects.toMatchObject({ code: "invalid" });
    expect(await save("auto")).toEqual([]);
    expect(
      await db.select().from(appSettings).where(eq(appSettings.key, CONFIGURATION_KEY)),
    ).toEqual([]);
    expect(await audits()).toEqual([]);
  });

  it("merges simultaneous disjoint first saves and audits only real changes including reset", async () => {
    const { id } = await product("manual");
    await Promise.all([
      save(id),
      updateSettings({ actor: admin, changes: { "llm.dailyTokenBudget": "912" }, database: db }),
    ]);
    expect(await getHeroProductId(db)).toBe(id);
    expect(await save(id, "auto")).toEqual([]);
    await save("auto", id, { ...admin, role: "owner" });
    expect(await getHeroProductId(db)).toBe("auto");
    const [config] = await db
      .select()
      .from(appSettings)
      .where(eq(appSettings.key, CONFIGURATION_KEY));
    expect(config?.value).toMatchObject({
      "llm.dailyTokenBudget": 912,
      [HERO_PRODUCT_KEY]: "auto",
    });
    const log = await audits();
    expect(log).toHaveLength(2);
    expect(log).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ before: { value: null }, after: { value: id } }),
        expect.objectContaining({ before: { value: id }, after: { value: "auto" } }),
      ]),
    );
  });

  it("permits only one competing pin and rejects stale resets", async () => {
    const first = await product("first");
    const second = await product("second");
    const results = await Promise.allSettled([save(first.id), save(second.id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "conflict" },
    });
    const winner = await getHeroProductId(db);
    expect([first.id, second.id]).toContain(winner);
    await expect(save("auto")).rejects.toMatchObject({ code: "conflict" });
    expect(await audits()).toHaveLength(1);
    expect(await getHeroProductId(db)).toBe(winner);
  });

  it("reports each pin outage once, uses Automatic without writing, then reads the saved pin", async () => {
    const top = await product("top", { was: 2000 });
    const pin = await product("pin");
    await save(pin.id);
    expect(await getHeroProductId(db)).toBe(pin.id);
    vi.stubEnv("LOG_LEVEL", "warn");
    const log = vi.spyOn(process.stderr, "write");
    try {
      for (const outage of [1, 2]) {
        // Only this test's disposable settings table is unavailable. Catalog reads still work.
        await fixture.client`alter table app_settings rename to lite_settings_offline`;
        try {
          expect(await getHeroProductId(db)).toBe("auto");
          expect((await loadHomeProducts(await getHeroProductId(db), db)).hero?.id).toBe(top.id);
        } finally {
          await fixture.client`alter table lite_settings_offline rename to app_settings`;
        }
        expect(await getHeroProductId(db)).toBe(pin.id);
        const warnings = log.mock.calls
          .map(([chunk]) => String(chunk))
          .filter((line) => line.includes('"scope":"storefront.hero"'));
        expect(warnings).toHaveLength(outage);
        expect(warnings[0]).toContain('"level":"warn"');
        expect(warnings[0]).not.toMatch(/app_settings|select |configuration|postgres/i);
        expect(warnings[0]).not.toContain(pin.id);
      }
      expect(await audits()).toHaveLength(1);
    } finally {
      log.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("reads fresh product details, falls back on lost availability/deletion and ignores corrupt JSON values", async () => {
    const best = await product("best", { was: 2000 });
    const pin = await product("pin");
    const current = async () => (await loadHomeProducts(await getHeroProductId(db), db)).hero;
    await save(pin.id);
    await db
      .update(products)
      .set({ title: "Renamed", slug: "lite-renamed" })
      .where(eq(products.id, pin.id));
    await db
      .update(productVariants)
      .set({ priceInCents: 456 })
      .where(eq(productVariants.id, pin.variantId));
    expect(await current()).toMatchObject({
      title: "Renamed",
      slug: "lite-renamed",
      priceInCents: 456,
    });
    await db
      .update(inventoryLevels)
      .set({ availableStock: 0 })
      .where(eq(inventoryLevels.variantId, pin.variantId));
    expect((await current())?.id).toBe(best.id);
    expect(await getHeroProductId(db)).toBe(pin.id);
    await db.delete(products).where(eq(products.id, pin.id));
    expect((await current())?.id).toBe(best.id);
    await db
      .update(appSettings)
      .set({ value: { [HERO_PRODUCT_KEY]: ["bad"] } })
      .where(eq(appSettings.key, CONFIGURATION_KEY));
    expect(await getHeroProductId(db)).toBe("auto");
    expect((await current())?.id).toBe(best.id);
  });
});
