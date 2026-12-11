import { describe, it, expect, beforeAll } from "vitest";
import { eq } from "drizzle-orm";
import { runMigrations } from "../../src/infrastructure/db/migrate";
import { runSeeds } from "../../src/infrastructure/db/seed";
import { catalogService } from "../../src/modules/catalog/service";
import { db } from "../../src/infrastructure/db/client";
import { products, productVariants } from "../../src/infrastructure/db/schema";

describe("Integration: Catalog Module", () => {
  beforeAll(async () => {
    await runMigrations();
    await runSeeds();
  });

  it("retrieves seeded categories and active products", async () => {
    const categories = await catalogService.listCategories();
    expect(categories.length).toBeGreaterThanOrEqual(2);

    const products = await catalogService.listProducts();
    expect(products.length).toBeGreaterThanOrEqual(1);

    const firstProduct = products[0];
    expect(firstProduct?.variants.length).toBeGreaterThanOrEqual(1);
    expect(firstProduct?.variants[0]?.inventoryLevel).toBeDefined();
  });

  it("retrieves a product by slug with variants and image relations", async () => {
    const product = await catalogService.getProductBySlug("classic-hoodie");
    expect(product).not.toBeNull();
    expect(product?.title).toBe("Classic Commerce Hoodie");
    expect(product?.variants.length).toBe(3); // S, M, L
    expect(product?.variants[0]?.priceInCents).toBe(5900);
  });

  it("allows admin to create a new product with variants and initial stock", async () => {
    const created = await catalogService.createProduct({
      title: "Test Running Shoes",
      slug: `test-running-shoes-${Date.now()}`,
      description: "High performance road running shoes",
      variants: [
        {
          name: "Size 10 - Blue",
          sku: `SHOE-10-BLU-${Date.now()}`,
          priceInCents: 12000,
          currency: "USD",
          options: { size: "10", color: "blue" },
          initialStock: 25,
        },
      ],
      images: [
        {
          url: "https://images.commerce.local/shoe.jpg",
          altText: "Shoe main view",
          sortOrder: 0,
        },
      ],
    });

    expect(created.id).toBeDefined();

    const fetched = await catalogService.getProductById(created.id);
    expect(fetched).not.toBeNull();
    expect(fetched?.variants[0]?.inventoryLevel?.availableStock).toBe(25);
  });

  // --- ISS-113: product core schema fields (migration 0003) ---

  it("round-trips public attributes on products, including the {} default", async () => {
    const suffix = Date.now();
    const [withAttrsRow] = await db
      .insert(products)
      .values({
        title: `ISS-113 Facet Probe ${suffix}`,
        slug: `iss113-facet-probe-${suffix}`,
        productType: "physical",
        attributes: { material: "Merino Wool", fit: "Regular" },
      })
      .returning();
    const [bareRow] = await db
      .insert(products)
      .values({
        title: `ISS-113 Facet Probe Bare ${suffix}`,
        slug: `iss113-facet-probe-bare-${suffix}`,
        productType: "physical",
      })
      .returning();
    const withAttrs = withAttrsRow!;
    const bare = bareRow!;

    const [fetched] = await db
      .select()
      .from(products)
      .where(eq(products.id, withAttrs.id))
      .limit(1);
    expect(fetched?.attributes).toEqual({ material: "Merino Wool", fit: "Regular" });

    const [fetchedBare] = await db.select().from(products).where(eq(products.id, bare.id)).limit(1);
    expect(fetchedBare?.attributes).toEqual({});
  });

  it("round-trips variant sale and logistics fields (nullable)", async () => {
    const suffix = Date.now();
    const [productRow] = await db
      .insert(products)
      .values({
        title: `ISS-113 Variant Probe ${suffix}`,
        slug: `iss113-variant-probe-${suffix}`,
        productType: "physical",
      })
      .returning();
    const product = productRow!;

    await db.insert(productVariants).values({
      productId: product.id,
      sku: `ISS113-SALE-${suffix}`,
      name: "Sale variant",
      priceInCents: 12000,
      compareAtPriceInCents: 15000,
      weightGrams: 450,
      dimensionsJson: { lengthCm: 30, widthCm: 25, heightCm: 5 },
    });
    await db.insert(productVariants).values({
      productId: product.id,
      sku: `ISS113-PLAIN-${suffix}`,
      name: "Plain variant",
      priceInCents: 9900,
    });

    const variants = await db
      .select()
      .from(productVariants)
      .where(eq(productVariants.productId, product.id));
    const sale = variants.find((v) => v.sku === `ISS113-SALE-${suffix}`);
    const plain = variants.find((v) => v.sku === `ISS113-PLAIN-${suffix}`);

    expect(sale?.compareAtPriceInCents).toBe(15000);
    expect(sale?.weightGrams).toBe(450);
    expect(sale?.dimensionsJson).toEqual({ lengthCm: 30, widthCm: 25, heightCm: 5 });

    expect(plain?.compareAtPriceInCents).toBeNull();
    expect(plain?.weightGrams).toBeNull();
    expect(plain?.dimensionsJson).toBeNull();
  });

  it("updates metadata/images/options and keeps a newly inserted variant active", async () => {
    const suffix = Date.now();
    const slug = `update-probe-${suffix}`;
    const smallSku = `UP-S-${suffix}`;
    const mediumSku = `UP-M-${suffix}`;
    const largeSku = `UP-L-${suffix}`;

    const created = await catalogService.createProduct({
      title: `Update probe ${suffix}`,
      slug,
      description: "before",
      productType: "physical",
      attributes: { material: "cotton" },
      metadata: { source: "create" },
      images: [{ url: "https://example.com/old.png", altText: "Old", sortOrder: 0 }],
      variants: [
        {
          name: "Small",
          sku: smallSku,
          priceInCents: 1000,
          currency: "USD",
          options: { size: "S" },
          initialStock: 5,
        },
        {
          name: "Medium",
          sku: mediumSku,
          priceInCents: 1000,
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
    await catalogService.archiveProduct(created.id);

    const before = (await catalogService.getProductById(created.id))!;
    const small = before.variants.find((variant) => variant.sku === smallSku)!;
    const option = before.options[0]!;
    const sValue = option.values.find((value) => value.value === "S")!;
    const mValue = option.values.find((value) => value.value === "M")!;

    await catalogService.updateProduct(created.id, {
      title: `Update probe ${suffix} edited`,
      slug,
      description: "after",
      productType: "physical",
      // isArchived is omitted: the stored archive state must be preserved.
      attributes: { material: "linen" },
      metadata: { source: "update", extra: true },
      images: [{ url: "https://example.com/new.png", altText: "New", sortOrder: 0 }],
      variants: [
        {
          id: small.id,
          name: "Small edited",
          sku: smallSku,
          priceInCents: 1200,
          currency: "USD",
          options: { size: "S" },
          isActive: true,
        },
        {
          name: "Large",
          sku: largeSku,
          priceInCents: 1300,
          currency: "USD",
          options: { size: "L" },
          initialStock: 3,
          isActive: true,
        },
      ],
      options: [
        {
          id: option.id,
          name: "Size",
          type: "select",
          required: true,
          sortOrder: 0,
          values: [
            { id: sValue.id, value: "S", priceDeltaInCents: 100, sortOrder: 0 },
            { id: mValue.id, value: "M", priceDeltaInCents: 200, sortOrder: 1 },
            { value: "L", priceDeltaInCents: 300, sortOrder: 2 },
          ],
        },
      ],
    });

    const after = (await catalogService.getProductById(created.id))!;
    expect(after.isArchived).toBe(true);
    expect(after.metadata).toEqual({ source: "update", extra: true });
    expect(after.description).toBe("after");
    expect(after.attributes).toEqual({ material: "linen" });
    expect(after.images).toHaveLength(1);
    expect(after.images[0]?.url).toBe("https://example.com/new.png");

    const afterSmall = after.variants.find((variant) => variant.sku === smallSku)!;
    const afterMedium = after.variants.find((variant) => variant.sku === mediumSku)!;
    const afterLarge = after.variants.find((variant) => variant.sku === largeSku)!;
    expect(afterSmall.options).toEqual({ size: "S" });
    expect(afterSmall.priceInCents).toBe(1200);
    expect(afterMedium.isActive).toBe(false);
    expect(afterLarge.isActive).toBe(true);
    expect(afterLarge.inventoryLevel?.totalStock).toBe(3);

    const afterOption = after.options[0]!;
    expect(afterOption.values.map((value) => value.value)).toEqual(["S", "M", "L"]);
    expect(afterOption.values.find((value) => value.id === sValue.id)?.priceDeltaInCents).toBe(100);
    expect(afterOption.values.find((value) => value.id === mValue.id)?.priceDeltaInCents).toBe(200);
    expect(afterOption.values.find((value) => value.value === "L")?.priceDeltaInCents).toBe(300);
  });
});
