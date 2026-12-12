import { beforeAll, describe, expect, it } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../src/infrastructure/db/client";
import {
  adminAuditLog,
  inventoryLevels,
  productVariants,
  products,
  users,
} from "../../src/infrastructure/db/schema";
import {
  commitCatalogImport,
  previewCatalogImport,
} from "../../src/modules/catalog/import/service";
import { catalogService } from "../../src/modules/catalog/service";
import { inventoryService } from "../../src/modules/inventory/service";

let adminId: string;

beforeAll(async () => {
  const [admin] = await db.select().from(users).where(eq(users.email, "admin@commerce.local"));
  adminId = admin!.id;
});

function jsonCatalog(slug: string, sku: string) {
  return JSON.stringify([
    {
      slug,
      title: "Imported product",
      description: "Imported from a JSON file",
      variants: [
        {
          sku,
          name: "Small",
          priceInCents: 4900,
          currency: "USD",
          initialStock: 7,
          options: { size: "S" },
        },
        {
          sku: `${sku}-M`,
          name: "Medium",
          priceInCents: 4900,
          currency: "USD",
          initialStock: 3,
        },
      ],
      images: [{ url: "https://example.com/shirt.png", altText: "Shirt", sortOrder: 1 }],
      options: [
        {
          name: "Size",
          type: "select",
          required: true,
          sortOrder: 1,
          values: [
            { value: "S", priceDeltaInCents: 0, sortOrder: 1 },
            { value: "M", priceDeltaInCents: 0, sortOrder: 2 },
          ],
        },
      ],
    },
  ]);
}

describe("catalog import service (ISS-213)", () => {
  it("previews without writing catalog rows", async () => {
    const stamp = Date.now();
    const slug = `import-preview-${stamp}`;
    const sku = `IMP-PREVIEW-${stamp}`;
    const before = await db.select({ id: products.id }).from(products);
    const preview = await previewCatalogImport({
      text: jsonCatalog(slug, sku),
      filename: "catalog.json",
    });
    const after = await db.select({ id: products.id }).from(products);

    expect(preview.ok).toBe(true);
    expect(preview.summary).toMatchObject({ products: 1, variants: 2, errors: 0 });
    expect(after).toHaveLength(before.length);
  });

  it("commits products, variants, stock, and an audit row in one transaction", async () => {
    const stamp = Date.now();
    const slug = `import-commit-${stamp}`;
    const sku = `IMP-COMMIT-${stamp}`;

    const result = await commitCatalogImport({
      text: jsonCatalog(slug, sku),
      filename: "catalog.json",
      actorId: adminId,
      previewId: "preview-commit",
    });

    expect(result).toMatchObject({ ok: true, createdProducts: 1, createdVariants: 2 });
    const [product] = await db.select().from(products).where(eq(products.slug, slug));
    expect(product).toBeTruthy();
    const variants = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.productId, product!.id))
      .orderBy(productVariants.sku);
    expect(variants.map((variant) => variant.sku)).toEqual([sku, `${sku}-M`]);
    const small = variants.find((variant) => variant.sku === sku)!;
    const stock = await db
      .select()
      .from(inventoryLevels)
      .where(eq(inventoryLevels.variantId, small.id));
    expect(stock[0]?.availableStock).toBe(7);

    const audit = await db
      .select()
      .from(adminAuditLog)
      .where(
        and(
          eq(adminAuditLog.action, "catalog.import.commit"),
          eq(adminAuditLog.actorUserId, adminId),
        ),
      );
    expect(audit.length).toBeGreaterThan(0);

    // A lost response retry recovers the committed run from the audit row.
    const replay = await commitCatalogImport({
      text: jsonCatalog(slug, sku),
      filename: "catalog.json",
      actorId: adminId,
      previewId: "preview-commit",
    });
    expect(replay).toMatchObject({
      ok: true,
      replayed: true,
      createdProducts: 1,
      createdVariants: 2,
    });
    const sameProduct = await db.select().from(products).where(eq(products.slug, slug));
    expect(sameProduct).toHaveLength(1);
  });

  it("serializes concurrent same-file commits and returns one replay", async () => {
    const stamp = Date.now();
    const slug = `import-concurrent-${stamp}`;
    const sku = `IMP-CONCURRENT-${stamp}`;
    const input = {
      text: jsonCatalog(slug, sku),
      filename: "catalog.json",
      actorId: adminId,
      previewId: "preview-concurrent",
    };

    const [first, second] = await Promise.all([
      commitCatalogImport(input),
      commitCatalogImport(input),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect([first, second].filter((result) => result.replayed)).toHaveLength(1);
    const rows = await db.select().from(products).where(eq(products.slug, slug));
    expect(rows).toHaveLength(1);
  });

  it("updates an existing product on a repeated slug/SKU instead of creating a duplicate", async () => {
    const stamp = Date.now();
    const slug = `import-duplicate-${stamp}`;
    const sku = `IMP-DUP-${stamp}`;
    const first = await commitCatalogImport({
      text: jsonCatalog(slug, sku),
      filename: "catalog.json",
      actorId: adminId,
      previewId: "preview-duplicate",
    });
    expect(first.ok).toBe(true);

    const preview = await previewCatalogImport({
      text: jsonCatalog(slug, sku),
      filename: "catalog.json",
    });
    expect(preview.ok).toBe(true);
    expect(preview.summary).toMatchObject({ create: 0, update: 1, deactivate: 0 });

    const second = await commitCatalogImport({
      text: jsonCatalog(slug, sku),
      filename: "catalog.json",
      actorId: adminId,
      previewId: "preview-duplicate-2",
      expectedPlanHash: preview.planHash,
    });
    expect(second).toMatchObject({ ok: true, createdProducts: 0, updatedProducts: 1 });
    const rows = await db.select().from(products).where(eq(products.slug, slug));
    expect(rows).toHaveLength(1);
  });

  it("rejects a JSON file over the variant-work cap before database lookups", async () => {
    const stamp = Date.now();
    const variants = Array.from({ length: 5_001 }, (_, index) => ({
      sku: `CAP-${stamp}-${index}`,
      name: "Variant",
      priceInCents: 100,
    }));
    const text = JSON.stringify([{ slug: `cap-${stamp}`, title: "Cap", variants }]);
    const preview = await previewCatalogImport({ text, filename: "catalog.json" });
    expect(preview.ok).toBe(false);
    expect(preview.issues.some((issue) => /variants/.test(issue.message))).toBe(true);
  });

  it("starts a new import for a fresh preview after the old keys are freed", async () => {
    const stamp = Date.now();
    const slug = `import-fresh-${stamp}`;
    const sku = `IMP-FRESH-${stamp}`;
    const first = await commitCatalogImport({
      text: jsonCatalog(slug, sku),
      filename: "catalog.json",
      actorId: adminId,
      previewId: "preview-old",
    });
    expect(first.ok).toBe(true);

    const [product] = await db.select().from(products).where(eq(products.slug, slug));
    await db.delete(products).where(eq(products.id, product!.id));

    const fresh = await commitCatalogImport({
      text: jsonCatalog(slug, sku),
      filename: "catalog.json",
      actorId: adminId,
      previewId: "preview-new",
    });
    expect(fresh.ok).toBe(true);
    expect(fresh.replayed).toBeUndefined();
    const rows = await db.select().from(products).where(eq(products.slug, slug));
    expect(rows).toHaveLength(1);
  });

  it("updates a product, adds a variant, and deactivates an omitted variant only after confirmation", async () => {
    const stamp = Date.now();
    const slug = `import-upsert-${stamp}`;
    const skuA = `UPS-A-${stamp}`;
    const skuB = `UPS-B-${stamp}`;
    const skuC = `UPS-C-${stamp}`;

    const seed = await catalogService.createProduct({
      title: `Upsert seed ${stamp}`,
      slug,
      description: "seed",
      productType: "physical",
      attributes: { material: "cotton" },
      metadata: { source: "seed" },
      images: [{ url: "https://example.com/seed.png", altText: "Seed", sortOrder: 0 }],
      variants: [
        {
          name: "A",
          sku: skuA,
          priceInCents: 1000,
          currency: "USD",
          options: { size: "S" },
          initialStock: 5,
        },
        {
          name: "B",
          sku: skuB,
          priceInCents: 1100,
          currency: "USD",
          options: { size: "M" },
          initialStock: 5,
        },
      ],
      options: [
        {
          name: "Size",
          type: "select",
          required: true,
          sortOrder: 0,
          values: [
            { value: "S", priceDeltaInCents: 0, sortOrder: 0 },
            { value: "M", priceDeltaInCents: 0, sortOrder: 1 },
          ],
        },
      ],
    });

    const text = JSON.stringify([
      {
        slug,
        title: `Upsert updated ${stamp}`,
        description: "updated",
        metadata: { source: "import" },
        images: [{ url: "https://example.com/new.png", altText: "New", sortOrder: 0 }],
        variants: [
          {
            sku: skuA,
            name: "A updated",
            priceInCents: 2000,
            currency: "USD",
            options: { size: "S" },
            stock: 4,
            stockMode: "set",
          },
          {
            sku: skuC,
            name: "C",
            priceInCents: 3000,
            currency: "USD",
            options: { size: "L" },
            stock: 2,
            stockMode: "set",
          },
        ],
        options: [
          {
            name: "Size",
            type: "select",
            required: true,
            sortOrder: 0,
            values: [
              { value: "S", priceDeltaInCents: 100, sortOrder: 0 },
              { value: "M", priceDeltaInCents: 0, sortOrder: 1 },
              { value: "L", priceDeltaInCents: 300, sortOrder: 2 },
            ],
          },
        ],
      },
    ]);

    const preview = await previewCatalogImport({ text, filename: "catalog.json" });
    expect(preview.ok).toBe(true);
    expect(preview.summary).toMatchObject({ create: 0, update: 1, deactivate: 1 });
    expect(preview.deactivations.map((item) => item.sku)).toContain(skuB);

    const unconfirmed = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `upsert-${stamp}-unconfirmed`,
      expectedPlanHash: preview.planHash,
    });
    expect(unconfirmed.ok).toBe(false);
    expect(unconfirmed.issues.some((issue) => issue.code === "deactivations_unconfirmed")).toBe(
      true,
    );
    expect((await catalogService.getProductBySlug(slug))?.title).toBe(`Upsert seed ${stamp}`);

    const committed = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `upsert-${stamp}-confirmed`,
      expectedPlanHash: preview.planHash,
      confirmDeactivations: true,
    });
    expect(committed).toMatchObject({
      ok: true,
      createdProducts: 0,
      updatedProducts: 1,
      createdVariants: 1,
      deactivatedVariants: 1,
    });

    const updated = (await catalogService.getProductById(seed.id))!;
    expect(updated.title).toBe(`Upsert updated ${stamp}`);
    expect(updated.metadata).toEqual({ source: "import" });
    expect(updated.images.map((image) => image.url)).toEqual(["https://example.com/new.png"]);
    const a = updated.variants.find((variant) => variant.sku === skuA)!;
    const b = updated.variants.find((variant) => variant.sku === skuB)!;
    const c = updated.variants.find((variant) => variant.sku === skuC)!;
    expect(a.priceInCents).toBe(2000);
    expect(a.inventoryLevel?.totalStock).toBe(4);
    expect(b.isActive).toBe(false);
    expect(c.isActive).toBe(true);
    expect(c.inventoryLevel?.totalStock).toBe(2);
    expect(updated.options[0]?.values.map((value) => value.value)).toEqual(["S", "M", "L"]);
    expect(updated.options[0]?.values.find((value) => value.value === "S")?.priceDeltaInCents).toBe(
      100,
    );
  });

  it("applies a delta stock once per preview and preserves omitted images", async () => {
    const stamp = Date.now();
    const slug = `import-delta-${stamp}`;
    const sku = `DELTA-${stamp}`;
    await catalogService.createProduct({
      title: `Delta ${stamp}`,
      slug,
      images: [{ url: "https://example.com/delta.png", altText: "Delta", sortOrder: 0 }],
      variants: [
        {
          name: "One",
          sku,
          priceInCents: 1000,
          currency: "USD",
          options: {},
          initialStock: 10,
        },
      ],
    });

    const text = JSON.stringify([
      {
        slug,
        title: `Delta ${stamp}`,
        variants: [
          { sku, name: "One", priceInCents: 1000, currency: "USD", stock: 3, stockMode: "delta" },
        ],
      },
    ]);
    const preview = await previewCatalogImport({ text, filename: "catalog.json" });
    expect(preview.ok).toBe(true);

    const first = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `delta-${stamp}-1`,
      expectedPlanHash: preview.planHash,
    });
    expect(first).toMatchObject({ ok: true, stockChanges: 1 });

    const afterFirst = (await catalogService.getProductBySlug(slug))!;
    expect(afterFirst.variants[0]?.inventoryLevel?.totalStock).toBe(13);
    expect(afterFirst.images).toHaveLength(1);

    const replay = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `delta-${stamp}-1`,
      expectedPlanHash: preview.planHash,
    });
    expect(replay.replayed).toBe(true);
    const afterReplay = (await catalogService.getProductBySlug(slug))!;
    expect(afterReplay.variants[0]?.inventoryLevel?.totalStock).toBe(13);

    const freshPreview = await previewCatalogImport({ text, filename: "catalog.json" });
    const fresh = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `delta-${stamp}-2`,
      expectedPlanHash: freshPreview.planHash,
    });
    expect(fresh.ok).toBe(true);
    const afterFresh = (await catalogService.getProductBySlug(slug))!;
    expect(afterFresh.variants[0]?.inventoryLevel?.totalStock).toBe(16);
  });

  it("rejects a SKU owned by another product without writing the new product", async () => {
    const stamp = Date.now();
    const ownerSlug = `import-owner-${stamp}`;
    const newSlug = `import-new-${stamp}`;
    const sku = `OWNED-${stamp}`;
    await catalogService.createProduct({
      title: `Owner ${stamp}`,
      slug: ownerSlug,
      variants: [
        { name: "One", sku, priceInCents: 1000, currency: "USD", options: {}, initialStock: 1 },
      ],
    });

    const text = JSON.stringify([
      {
        slug: newSlug,
        title: `New ${stamp}`,
        variants: [{ sku, name: "One", priceInCents: 1000, currency: "USD" }],
      },
    ]);
    const preview = await previewCatalogImport({ text, filename: "catalog.json" });
    expect(preview.ok).toBe(false);
    expect(preview.issues.some((issue) => issue.code === "sku_conflict")).toBe(true);

    const result = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `conflict-${stamp}`,
      expectedPlanHash: preview.planHash,
    });
    expect(result.ok).toBe(false);
    expect(await catalogService.getProductBySlug(newSlug)).toBeNull();
  });

  it("matches a case-only SKU to the existing variant and preserves the stored SKU", async () => {
    const stamp = Date.now();
    const slug = `import-case-${stamp}`;
    const sku = `Case-SKU-${stamp}`;
    const seed = await catalogService.createProduct({
      title: `Case seed ${stamp}`,
      slug,
      variants: [
        { name: "One", sku, priceInCents: 1000, currency: "USD", options: {}, initialStock: 1 },
      ],
    });

    const text = JSON.stringify([
      {
        slug,
        title: `Case updated ${stamp}`,
        variants: [
          {
            sku: sku.toLowerCase(),
            name: "One",
            priceInCents: 1200,
            currency: "USD",
          },
        ],
      },
    ]);
    const preview = await previewCatalogImport({ text, filename: "catalog.json" });
    expect(preview.ok).toBe(true);
    expect(preview.summary).toMatchObject({ create: 0, update: 1 });

    const result = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `case-${stamp}`,
      expectedPlanHash: preview.planHash,
    });
    expect(result.ok).toBe(true);
    const product = (await catalogService.getProductById(seed.id))!;
    expect(product.variants[0]?.sku).toBe(sku);
    expect(product.variants[0]?.priceInCents).toBe(1200);
  });

  it("reports a set-stock target below reserved instead of writing it", async () => {
    const stamp = Date.now();
    const slug = `import-reserved-${stamp}`;
    const sku = `RESERVED-${stamp}`;
    const seed = await catalogService.createProduct({
      title: `Reserved ${stamp}`,
      slug,
      variants: [
        { name: "One", sku, priceInCents: 1000, currency: "USD", options: {}, initialStock: 10 },
      ],
    });
    const variant = (await catalogService.getProductById(seed.id))!.variants[0]!;
    await inventoryService.reserveStock([{ variantId: variant.id, quantity: 4 }]);

    const text = JSON.stringify([
      {
        slug,
        title: `Reserved ${stamp}`,
        variants: [
          { sku, name: "One", priceInCents: 1000, currency: "USD", stock: 3, stockMode: "set" },
        ],
      },
    ]);
    const preview = await previewCatalogImport({ text, filename: "catalog.json" });
    expect(preview.ok).toBe(false);
    expect(preview.issues.some((issue) => issue.code === "stock_below_reserved")).toBe(true);

    const result = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `reserved-${stamp}`,
      expectedPlanHash: preview.planHash,
    });
    expect(result.ok).toBe(false);
    const stock = await inventoryService.getStock(variant.id);
    expect(stock).toMatchObject({ totalStock: 10, reservedStock: 4, availableStock: 6 });
  });

  it("enforces case-insensitive SKU uniqueness under concurrent creates", async () => {
    const stamp = Date.now();
    const results = await Promise.allSettled([
      catalogService.createProduct({
        title: `Case A ${stamp}`,
        slug: `case-a-${stamp}`,
        variants: [
          {
            name: "One",
            sku: `DUP-CASE-${stamp}`,
            priceInCents: 100,
            currency: "USD",
            options: {},
            initialStock: 1,
          },
        ],
      }),
      catalogService.createProduct({
        title: `Case B ${stamp}`,
        slug: `case-b-${stamp}`,
        variants: [
          {
            name: "One",
            sku: `dup-case-${stamp}`,
            priceInCents: 100,
            currency: "USD",
            options: {},
            initialStock: 1,
          },
        ],
      }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    await db.delete(products).where(inArray(products.slug, [`case-a-${stamp}`, `case-b-${stamp}`]));
  });

  it("rejects stock above the database range and repeated option names in preview", async () => {
    const stamp = Date.now();
    const slug = `import-range-${stamp}`;
    const sku = `RANGE-${stamp}`;
    await catalogService.createProduct({
      title: `Range ${stamp}`,
      slug,
      variants: [
        { name: "One", sku, priceInCents: 1000, currency: "USD", options: {}, initialStock: 1 },
      ],
    });

    const stockText = JSON.stringify([
      {
        slug,
        title: `Range ${stamp}`,
        variants: [
          {
            sku,
            name: "One",
            priceInCents: 1000,
            currency: "USD",
            stock: 2_147_483_648,
            stockMode: "set",
          },
        ],
      },
    ]);
    const stockPreview = await previewCatalogImport({ text: stockText, filename: "catalog.json" });
    expect(stockPreview.ok).toBe(false);
    expect(stockPreview.issues.some((issue) => issue.code === "stock_out_of_range")).toBe(true);

    const duplicateOptionText = JSON.stringify([
      {
        slug: `import-options-${stamp}`,
        title: `Options ${stamp}`,
        variants: [{ sku: `OPT-${stamp}`, name: "One", priceInCents: 1000, currency: "USD" }],
        options: [
          {
            name: "Addon",
            type: "select",
            required: false,
            values: [{ value: "A" }],
          },
          {
            name: "Addon",
            type: "text",
            required: false,
            values: [],
          },
        ],
      },
    ]);
    const optionPreview = await previewCatalogImport({
      text: duplicateOptionText,
      filename: "catalog.json",
    });
    expect(optionPreview.ok).toBe(false);
    expect(optionPreview.issues.some((issue) => issue.code === "option_conflict")).toBe(true);
  });

  it("returns preview_stale when the stored product changes after preview", async () => {
    const stamp = Date.now();
    const slug = `import-stale-${stamp}`;
    const sku = `STALE-${stamp}`;
    await catalogService.createProduct({
      title: `Stale seed ${stamp}`,
      slug,
      variants: [
        { name: "One", sku, priceInCents: 1000, currency: "USD", options: {}, initialStock: 1 },
      ],
    });

    const text = JSON.stringify([
      {
        slug,
        title: `Imported title ${stamp}`,
        variants: [{ sku, name: "One", priceInCents: 1200, currency: "USD" }],
      },
    ]);
    const preview = await previewCatalogImport({ text, filename: "catalog.json" });
    expect(preview.ok).toBe(true);

    await db
      .update(products)
      .set({ title: `Admin title ${stamp}`, updatedAt: new Date() })
      .where(eq(products.slug, slug));

    const result = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `stale-${stamp}`,
      expectedPlanHash: preview.planHash,
    });
    expect(result.ok).toBe(false);
    expect(result.issues.some((issue) => issue.code === "preview_stale")).toBe(true);
    const after = (await catalogService.getProductBySlug(slug))!;
    expect(after.title).toBe(`Admin title ${stamp}`);
    expect(after.variants[0]?.priceInCents).toBe(1000);
  });

  it("reports an unknown category slug", async () => {
    const stamp = Date.now();
    const text = JSON.stringify([
      {
        slug: `import-category-${stamp}`,
        title: "Category test",
        categorySlug: `missing-${stamp}`,
        variants: [{ sku: `IMP-CAT-${stamp}`, name: "One", priceInCents: 100 }],
      },
    ]);
    const preview = await previewCatalogImport({ text, filename: "catalog.json" });
    expect(preview.ok).toBe(false);
    expect(preview.issues.some((issue) => issue.field === "categorySlug")).toBe(true);
  });

  it("records transport and objectKeyHash on commitCatalogImport without leaking the raw key", async () => {
    const stamp = Date.now();
    const slug = `import-transport-${stamp}`;
    const sku = `IMP-TR-${stamp}`;
    const text = jsonCatalog(slug, sku);

    const result = await commitCatalogImport({
      text,
      filename: "catalog.json",
      actorId: adminId,
      previewId: `presigned-${stamp}`,
      transport: "presigned",
      objectKeyHash: "a".repeat(64),
    });

    expect(result).toMatchObject({ ok: true, createdProducts: 1, createdVariants: 2 });

    const [audit] = await db
      .select({ after: adminAuditLog.after })
      .from(adminAuditLog)
      .where(
        and(
          eq(adminAuditLog.action, "catalog.import.commit"),
          eq(adminAuditLog.actorUserId, adminId),
        ),
      )
      .orderBy(adminAuditLog.createdAt);

    const rows = await db
      .select({ after: adminAuditLog.after })
      .from(adminAuditLog)
      .where(
        and(
          eq(adminAuditLog.action, "catalog.import.commit"),
          eq(adminAuditLog.actorUserId, adminId),
        ),
      );
    const matching = rows.find(
      (row) => (row.after as Record<string, unknown> | null)?.previewId === `presigned-${stamp}`,
    );
    expect(matching?.after).toMatchObject({
      transport: "presigned",
      objectKeyHash: "a".repeat(64),
    });
    expect(audit).toBeTruthy();

    await db.delete(products).where(eq(products.slug, slug));
  });
});
