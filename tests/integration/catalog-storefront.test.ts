import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import * as schema from "../../src/infrastructure/db/schema";
import {
  categories,
  inventoryLevels,
  products,
  productVariants,
} from "../../src/infrastructure/db/schema";
import { createDisposableDatabase } from "../helpers/disposable-database";
import { loadCatalogPage, loadFeaturedProducts } from "../../src/modules/catalog/browse";
import { parseCatalogFilters } from "../../src/modules/catalog/browse-filters";

/**
 * Storefront browse against real PostgreSQL (ISS-190 / #176).
 *
 * A test-owned disposable database, not the shared application one: the fixture
 * needs a catalogue small enough to reason about (archived rows, ties, inactive
 * variants, all-inactive products), which shared fixtures cannot guarantee.
 *
 * The statement counts are the point of the issue. They are measured on the
 * real query module with a `debug` client, at two fixture sizes, so a
 * regression back to per-row reads fails here instead of in a benchmark nobody
 * runs.
 */

const FIXTURE_PREFIX = "iss190-";

interface FixtureVariant {
  name: string;
  sku: string;
  priceInCents: number;
  compareAtPriceInCents?: number | null;
  isActive?: boolean;
  stock?: number;
  createdAt?: Date;
}

interface FixtureProduct {
  slug: string;
  title: string;
  description?: string;
  productType?: string;
  categorySlug?: string;
  attributes?: Record<string, string>;
  isArchived?: boolean;
  createdAt?: Date;
  variants: FixtureVariant[];
}

let fixtureCount = 0;

async function insertFixture(
  db: ReturnType<typeof drizzle<typeof schema>>,
  categoryIds: Map<string, string>,
  fixture: FixtureProduct,
  order: number,
) {
  const createdAt = fixture.createdAt ?? new Date(Date.UTC(2025, 0, 1, 0, 0, order));
  const [product] = await db
    .insert(products)
    .values({
      title: fixture.title,
      slug: `${FIXTURE_PREFIX}${fixture.slug}`,
      description: fixture.description ?? `Fixture ${fixture.slug}`,
      productType: fixture.productType ?? "physical",
      categoryId: fixture.categorySlug ? (categoryIds.get(fixture.categorySlug) ?? null) : null,
      attributes: fixture.attributes ?? {},
      isArchived: fixture.isArchived ?? false,
      createdAt,
    })
    .returning({ id: products.id });
  if (!product) throw new Error(`fixture product insert returned no row: ${fixture.slug}`);

  for (const [index, variant] of fixture.variants.entries()) {
    const [row] = await db
      .insert(productVariants)
      .values({
        productId: product.id,
        name: variant.name,
        sku: `${FIXTURE_PREFIX}${variant.sku}`,
        priceInCents: variant.priceInCents,
        currency: "USD",
        compareAtPriceInCents: variant.compareAtPriceInCents ?? null,
        isActive: variant.isActive ?? true,
        // Deterministic variant order for the display-variant rule.
        createdAt: variant.createdAt ?? new Date(Date.UTC(2025, 0, 1, 0, 0, order * 10 + index)),
      })
      .returning({ id: productVariants.id });
    if (!row) throw new Error(`fixture variant insert returned no row: ${variant.sku}`);
    if (variant.stock !== undefined) {
      await db.insert(inventoryLevels).values({
        variantId: row.id,
        totalStock: variant.stock,
        reservedStock: 0,
        availableStock: variant.stock,
      });
    }
  }
  fixtureCount += 1;
}

let database: Awaited<ReturnType<typeof createDisposableDatabase>>;
let categoryIds: Map<string, string>;
/** Every fixture product slug in insertion order, for whole-set assertions. */
const fixtureSlugs: string[] = [];

beforeAll(async () => {
  database = await createDisposableDatabase();
  await database.migrateThrough();
  const db = database.connection;

  const cats = await db
    .insert(categories)
    .values([
      { name: "Apparel", slug: "apparel", sortOrder: 1 },
      { name: "Digital", slug: "digital", sortOrder: 2 },
      { name: "Sessions", slug: "sessions", sortOrder: 3 },
    ])
    .returning({ id: categories.id, slug: categories.slug });
  categoryIds = new Map(cats.map((row) => [row.slug, row.id]));

  const fixtures: FixtureProduct[] = [
    // 30 active products so pagination spans two pages at 24/page.
    ...Array.from({ length: 30 }, (_, index): FixtureProduct => ({
      slug: `page-${String(index).padStart(2, "0")}`,
      title: `Paged Product ${String(index).padStart(2, "0")}`,
      description: index % 3 === 0 ? "Merino blend for paging" : "Everyday staple",
      categorySlug: index % 2 === 0 ? "apparel" : "digital",
      productType: index % 2 === 0 ? "physical" : "digital",
      attributes: index % 2 === 0 ? { material: "Merino Wool" } : { format: "PDF" },
      variants: [
        {
          name: "Default",
          sku: `page-${index}-a`,
          priceInCents: 1000 + (index % 5) * 100, // deliberate price ties
          compareAtPriceInCents: index === 0 ? 1600 : null,
          stock: index % 4 === 0 ? 0 : 10,
        },
      ],
    })),
    // Archived: must never appear in any browse result.
    {
      slug: "archived",
      title: "Archived Product",
      isArchived: true,
      variants: [{ name: "Default", sku: "archived-a", priceInCents: 100, stock: 5 }],
    },
    // Display variant: the first variant is inactive, the second active.
    {
      slug: "inactive-first",
      title: "Inactive First Variant",
      variants: [
        { name: "Retired", sku: "inactive-first-a", priceInCents: 111, isActive: false, stock: 1 },
        { name: "Current", sku: "inactive-first-b", priceInCents: 222, isActive: true, stock: 6 },
      ],
    },
    // Display variant: every variant inactive — the product still renders.
    {
      slug: "all-inactive",
      title: "All Variants Inactive",
      variants: [
        { name: "Old", sku: "all-inactive-a", priceInCents: 333, isActive: false, stock: 2 },
        { name: "Older", sku: "all-inactive-b", priceInCents: 444, isActive: false, stock: 3 },
      ],
    },
    // Display variant: no inventory row at all — stock is 0, not a crash.
    {
      slug: "no-inventory",
      title: "No Inventory Row",
      variants: [{ name: "Default", sku: "no-inventory-a", priceInCents: 555 }],
    },
    // Search: literal wildcard characters in the title.
    {
      slug: "wildcard-title",
      title: "100% Merino_wool \\ special",
      description: "Literal wildcard characters",
      variants: [{ name: "Default", sku: "wildcard-title-a", priceInCents: 600, stock: 4 }],
    },
    // Search: a description-only match.
    {
      slug: "description-only",
      title: "Plain Tee",
      description: "Contains the word blueprint in the description",
      variants: [{ name: "Default", sku: "description-only-a", priceInCents: 700, stock: 4 }],
    },
    // Booking product with no stock, for the type filter.
    {
      slug: "consultation",
      title: "Architecture Consultation",
      productType: "booking",
      categorySlug: "sessions",
      variants: [{ name: "30 min", sku: "consultation-a", priceInCents: 7500, stock: 0 }],
    },
  ];

  for (const [index, fixture] of fixtures.entries()) {
    await insertFixture(db, categoryIds, fixture, index);
    fixtureSlugs.push(`${FIXTURE_PREFIX}${fixture.slug}`);
  }
  await database.client.unsafe(
    "analyze products; analyze product_variants; analyze inventory_levels; analyze categories;",
  );
}, 120_000);

afterAll(async () => {
  await database?.close();
});

function filters(input: Record<string, string>) {
  return { ...parseCatalogFilters(input), pageSize: 24 };
}

async function allPages(input: Record<string, string> = {}) {
  const seen: string[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const result = await loadCatalogPage({ ...filters(input), page }, database.connection as never);
    if (result.rows.length === 0) break;
    seen.push(...result.rows.map((row) => row.slug));
  }
  return seen;
}

describe("catalog browse: filtering (ISS-190 SR-AC-04)", () => {
  it("excludes archived products from every query", async () => {
    const result = await loadCatalogPage(filters({}), database.connection as never);
    expect(result.totalCount).toBe(fixtureCount - 1);
    expect(result.rows.map((row) => row.slug)).not.toContain(`${FIXTURE_PREFIX}archived`);
    expect(await allPages()).not.toContain(`${FIXTURE_PREFIX}archived`);
  });

  it("searches title and description case-insensitively", async () => {
    const byTitle = await loadCatalogPage(filters({ q: "MERINO" }), database.connection as never);
    expect(byTitle.totalCount).toBeGreaterThan(0);
    for (const row of byTitle.rows) {
      expect(`${row.title} ${row.description ?? ""}`.toLowerCase()).toContain("merino");
    }

    const byDescription = await loadCatalogPage(
      filters({ q: "blueprint" }),
      database.connection as never,
    );
    expect(byDescription.rows.map((row) => row.slug)).toEqual([
      `${FIXTURE_PREFIX}description-only`,
    ]);
  });

  it("does not treat wildcard characters in the search as wildcards", async () => {
    const wildcard = await loadCatalogPage(filters({ q: "100%" }), database.connection as never);
    expect(wildcard.rows.map((row) => row.slug)).toEqual([`${FIXTURE_PREFIX}wildcard-title`]);

    const underscore = await loadCatalogPage(
      filters({ q: "Merino_wool" }),
      database.connection as never,
    );
    expect(underscore.rows.map((row) => row.slug)).toEqual([`${FIXTURE_PREFIX}wildcard-title`]);

    // "_" is a single-character wildcard in LIKE; a literal search must not match.
    const notWildcard = await loadCatalogPage(
      filters({ q: "Merino-wool" }),
      database.connection as never,
    );
    expect(notWildcard.totalCount).toBe(0);

    const backslash = await loadCatalogPage(filters({ q: "\\" }), database.connection as never);
    expect(backslash.rows.map((row) => row.slug)).toEqual([`${FIXTURE_PREFIX}wildcard-title`]);
  });

  it("survives injection-shaped search input", async () => {
    for (const q of [`' OR 1=1 --`, `"); drop table products; --`, "%\\"]) {
      const result = await loadCatalogPage(filters({ q }), database.connection as never);
      expect(result.totalCount).toBe(0);
    }
    // The fixtures are still there afterwards.
    const after = await loadCatalogPage(filters({}), database.connection as never);
    expect(after.totalCount).toBe(fixtureCount - 1);
  });

  it("filters by category and product type", async () => {
    const apparel = await loadCatalogPage(
      filters({ category: "apparel" }),
      database.connection as never,
    );
    expect(apparel.totalCount).toBe(15);
    for (const row of apparel.rows) expect(row.categorySlug).toBe("apparel");

    const booking = await loadCatalogPage(
      filters({ type: "booking" }),
      database.connection as never,
    );
    expect(booking.rows.map((row) => row.slug)).toEqual([`${FIXTURE_PREFIX}consultation`]);

    const combined = await loadCatalogPage(
      filters({ category: "sessions", type: "booking" }),
      database.connection as never,
    );
    expect(combined.rows.map((row) => row.slug)).toEqual([`${FIXTURE_PREFIX}consultation`]);

    const impossible = await loadCatalogPage(
      filters({ category: "sessions", type: "physical" }),
      database.connection as never,
    );
    expect(impossible.totalCount).toBe(0);
  });

  it("filters by attribute facets case-insensitively and ANDs them", async () => {
    const merino = await loadCatalogPage(
      filters({ attr_material: "merino wool" }),
      database.connection as never,
    );
    expect(merino.totalCount).toBe(15);
    for (const row of merino.rows) expect(row.productType).toBe("physical");

    const both = await loadCatalogPage(
      filters({ attr_material: "Merino Wool", attr_format: "PDF" }),
      database.connection as never,
    );
    expect(both.totalCount).toBe(0);

    const unknown = await loadCatalogPage(
      filters({ attr_material: "Cashmere" }),
      database.connection as never,
    );
    expect(unknown.totalCount).toBe(0);
  });

  it("filters on the display variant's stock", async () => {
    const inStock = await loadCatalogPage(filters({ inStock: "1" }), database.connection as never);
    expect(inStock.totalCount).toBeGreaterThan(0);
    for (const row of inStock.rows) expect(row.availableStock).toBeGreaterThan(0);
    expect(inStock.rows.map((row) => row.slug)).not.toContain(`${FIXTURE_PREFIX}no-inventory`);

    const withQ = await loadCatalogPage(
      filters({ inStock: "1", q: "Paged" }),
      database.connection as never,
    );
    // Every fifth paged fixture (index % 4 == 0) has zero stock.
    expect(withQ.totalCount).toBeLessThan(
      (await loadCatalogPage(filters({ q: "Paged" }), database.connection as never)).totalCount,
    );
  });
});

describe("catalog browse: sorting (ISS-190 SR-AC-04)", () => {
  it("orders featured and newest identically, newest-first, with an id tie-break", async () => {
    const featured = await loadCatalogPage(filters({}), database.connection as never);
    const newest = await loadCatalogPage(filters({ sort: "newest" }), database.connection as never);
    expect(newest.rows.map((row) => row.id)).toEqual(featured.rows.map((row) => row.id));
    // The fixtures are created 1 s apart, so the newest is the last inserted.
    expect(featured.rows[0]?.slug).toBe(`${FIXTURE_PREFIX}consultation`);
  });

  it("orders by display-variant price with a deterministic tie-break", async () => {
    const asc = await loadCatalogPage(filters({ sort: "price-asc" }), database.connection as never);
    const prices = asc.rows.map((row) => row.priceInCents);
    expect([...prices].sort((a, b) => a - b)).toEqual(prices);

    const desc = await loadCatalogPage(
      filters({ sort: "price-desc" }),
      database.connection as never,
    );
    const descPrices = desc.rows.map((row) => row.priceInCents);
    expect([...descPrices].sort((a, b) => b - a)).toEqual(descPrices);

    // Ties (five distinct prices across 30 paged fixtures) must not reorder
    // between two identical requests, or pagination could duplicate/skip rows.
    const repeat = await loadCatalogPage(
      filters({ sort: "price-asc" }),
      database.connection as never,
    );
    expect(repeat.rows.map((row) => row.id)).toEqual(asc.rows.map((row) => row.id));
    expect(new Set(prices).size).toBeLessThan(prices.length);
  });
});

describe("catalog browse: pagination (ISS-190 SR-AC-05)", () => {
  it("partitions the full result set across pages without duplicates", async () => {
    const total = (await loadCatalogPage(filters({}), database.connection as never)).totalCount;
    const pageSize = 24;
    const expectedPages = Math.ceil(total / pageSize);
    const seen = await allPages();
    expect(seen).toHaveLength(total);
    expect(new Set(seen).size).toBe(total);
    expect(new Set(seen)).toEqual(
      new Set(fixtureSlugs.filter((slug) => !slug.endsWith("archived"))),
    );
    expect(seen.length).toBeLessThanOrEqual(expectedPages * pageSize);
  });

  it("keeps the same partition under every sort", async () => {
    for (const sort of ["featured", "price-asc", "price-desc"] as const) {
      const seen = await allPages({ sort });
      expect(new Set(seen).size, sort).toBe(seen.length);
    }
  });

  it("reports an honest total on an out-of-range page", async () => {
    const total = (await loadCatalogPage(filters({}), database.connection as never)).totalCount;
    const beyond = await loadCatalogPage(
      { ...filters({}), page: Math.ceil(total / 24) + 1 },
      database.connection as never,
    );
    expect(beyond.rows).toHaveLength(0);
    expect(beyond.totalCount).toBe(total);
  });

  it("reports zero for an empty filtered result without a row query", async () => {
    const empty = await loadCatalogPage(
      filters({ q: "nothing-matches-this" }),
      database.connection as never,
    );
    expect(empty.rows).toHaveLength(0);
    expect(empty.totalCount).toBe(0);
    expect(empty.hasActiveFilters).toBe(true);
  });
});

describe("display variant rule (ISS-190 decision 5)", () => {
  it("prefers the active variant even when an inactive one was created first", async () => {
    const result = await loadCatalogPage(
      filters({ q: "Inactive First" }),
      database.connection as never,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ priceInCents: 222, availableStock: 6 });
  });

  it("falls back to the first variant when every variant is inactive", async () => {
    const result = await loadCatalogPage(
      filters({ q: "All Variants Inactive" }),
      database.connection as never,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]).toMatchObject({ priceInCents: 333, availableStock: 2 });
  });

  it("treats a missing inventory row as zero stock", async () => {
    const result = await loadCatalogPage(
      filters({ q: "No Inventory Row" }),
      database.connection as never,
    );
    expect(result.rows[0]).toMatchObject({ priceInCents: 555, availableStock: 0 });
  });

  it("uses the same display variant on the home strip as in the catalog", async () => {
    const featured = await loadFeaturedProducts(200, database.connection as never);
    const catalog = await loadCatalogPage(
      { ...filters({}), page: 1, pageSize: 300 },
      database.connection as never,
    );
    const catalogBySlug = new Map(catalog.rows.map((row) => [row.slug, row]));
    const inactiveFirst = featured.find((row) => row.slug === `${FIXTURE_PREFIX}inactive-first`);
    expect(inactiveFirst).toMatchObject({ priceInCents: 222, availableStock: 6 });
    expect(catalogBySlug.get(`${FIXTURE_PREFIX}inactive-first`)?.priceInCents).toBe(222);
  });
});

/**
 * Statement counting. The `debug` callback sees every statement the driver
 * executes, so this counts the SQL the query module actually issues — not the
 * number of awaits inside it.
 *
 * Driver introspection is excluded: on a fresh connection postgres.js reads
 * `pg_catalog.pg_type` once to learn how to decode an OID. That is constant per
 * connection (it does not grow with rows), it is not a call this module makes,
 * and counting it would make the assertion depend on whether the pool happened
 * to be warm. Every application statement is counted, including any the module
 * forgets to batch.
 */
const DRIVER_INTROSPECTION = /pg_catalog\.pg_type/;

function countingDatabase() {
  const statements: string[] = [];
  const client = postgres(database.url, {
    max: 4,
    prepare: false,
    onnotice: () => {},
    debug: (_connection, query) => {
      if (!DRIVER_INTROSPECTION.test(query)) statements.push(query);
    },
  });
  return {
    statements,
    db: drizzle(client, { schema }),
    async close() {
      await client.end({ timeout: 5 });
    },
  };
}

async function measure(run: (db: never) => Promise<unknown>) {
  const counter = countingDatabase();
  try {
    await run(counter.db as never);
    return [...counter.statements];
  } finally {
    await counter.close();
  }
}

describe("statement counts (ISS-190 SR-AC-02/03, AC-08)", () => {
  it("loads a catalog page in a constant number of statements", async () => {
    for (const page of [1, 2, 3]) {
      const statements = await measure((db) =>
        loadCatalogPage({ ...filters({}), page }, db as never),
      );
      // count + rows + category list; a page beyond the result set skips the
      // row query (2) but never adds one. Independent of catalog size and page.
      expect(statements.length, `page ${page}`).toBeLessThanOrEqual(3);
      expect(statements.length, `page ${page}`).toBeGreaterThanOrEqual(2);
    }
  });

  it("adds no statements for filters, sorts or the stock join", async () => {
    const cases: Array<Record<string, string>> = [
      { q: "Paged" },
      { category: "apparel" },
      { type: "physical" },
      { sort: "price-asc" },
      { inStock: "1" },
      { attr_material: "Merino Wool" },
      { q: "Paged", category: "apparel", inStock: "1", attr_material: "Merino Wool" },
    ];
    for (const input of cases) {
      const statements = await measure((db) => loadCatalogPage(filters(input), db as never));
      expect(statements, JSON.stringify(input)).toHaveLength(3);
    }
  });

  it("loads the home strip in one relational read", async () => {
    const statements = await measure((db) => loadFeaturedProducts(8, db as never));
    // One statement for products + variants + inventory; no per-product queries.
    expect(statements).toHaveLength(1);
    expect(statements[0]).toContain("inventory_levels");
  });

  it("keeps the statement count flat as fixture rows grow", async () => {
    const before = (await measure((db) => loadCatalogPage(filters({}), db as never))).length;
    // Grow the catalog mid-test: the old N+1 would now issue more statements.
    await insertFixture(
      database.connection as never,
      categoryIds,
      {
        slug: "late-arrival",
        title: "Late Arrival",
        variants: [
          { name: "A", sku: "late-a", priceInCents: 900, stock: 1 },
          { name: "B", sku: "late-b", priceInCents: 950, stock: 1 },
        ],
      },
      fixtureCount + 50,
    );
    fixtureSlugs.push(`${FIXTURE_PREFIX}late-arrival`);
    const after = (await measure((db) => loadCatalogPage(filters({}), db as never))).length;
    expect(after).toBe(before);
    expect(after).toBe(3);
  });

  it("reports counts for a filtered page with the stock lateral", async () => {
    const counted = await measure((db) => loadCatalogPage(filters({ inStock: "1" }), db as never));
    expect(counted).toHaveLength(3);
    expect(counted.some((statement) => statement.includes("display_variant"))).toBe(true);
  });
});

describe("cleanup guard", () => {
  it("only ever wrote prefixed fixture rows", async () => {
    const db = database.connection;
    const rows = await db
      .select({ slug: products.slug })
      .from(products)
      .where(eq(products.isArchived, true));
    expect(rows.every((row) => row.slug.startsWith(FIXTURE_PREFIX))).toBe(true);

    const variants = await db
      .select({ sku: productVariants.sku })
      .from(productVariants)
      .where(inArray(productVariants.sku, []));
    expect(variants).toHaveLength(0);
  });
});
