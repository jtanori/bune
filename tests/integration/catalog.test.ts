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

    const [fetchedBare] = await db
      .select()
      .from(products)
      .where(eq(products.id, bare.id))
      .limit(1);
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

    await db
      .insert(productVariants)
      .values({
        productId: product.id,
        sku: `ISS113-SALE-${suffix}`,
        name: "Sale variant",
        priceInCents: 12000,
        compareAtPriceInCents: 15000,
        weightGrams: 450,
        dimensionsJson: { lengthCm: 30, widthCm: 25, heightCm: 5 },
      });
    await db
      .insert(productVariants)
      .values({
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
});
