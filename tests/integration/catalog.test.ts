import { describe, it, expect, beforeAll } from "vitest";
import { runMigrations } from "../../src/infrastructure/db/migrate";
import { runSeeds } from "../../src/infrastructure/db/seed";
import { catalogService } from "../../src/modules/catalog/service";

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
});
