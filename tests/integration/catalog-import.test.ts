import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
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

  it("blocks a duplicate slug or SKU with a row-level issue", async () => {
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
    expect(preview.ok).toBe(false);
    expect(preview.issues.some((issue) => /already exists/.test(issue.message))).toBe(true);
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
    expect(preview.issues.some((issue) => /variants; the limit/.test(issue.message))).toBe(true);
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
});
